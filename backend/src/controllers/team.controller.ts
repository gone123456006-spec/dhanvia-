import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import mongoose, { mongo } from 'mongoose'
import nodemailer from 'nodemailer'
import { Readable } from 'node:stream'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errorHandler.js'
import { currentTeamMember, createTeamSession, destroyTeamSession, type TeamMember } from '../middleware/teamAuth.js'
import { LeadDocumentModel } from '../models/document.model.js'
import { LeadModel } from '../models/lead.model.js'
import { TeamOtpModel, TeamSessionModel } from '../models/teamAccess.model.js'
import { TeamMemberModel } from '../models/teamMember.model.js'
import { createLead } from '../services/leadLifecycle.js'
import { allowedUploadTypes } from './leadWorkspace.controller.js'
import { teamLeadSchema, teamOtpRequestSchema, teamOtpVerifySchema } from '../validation/schemas.js'
import { logger } from '../utils/logger.js'

const OTP_LIFETIME_MS = 10 * 60 * 1000

function hashOtp(code: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex')
}

function bucket() {
  if (!mongoose.connection.db) throw new HttpError(503, 'Database unavailable')
  return new mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'documents' })
}

function getMember(response: Response): TeamMember {
  return currentTeamMember(response)
}

export async function requestTeamOtp(request: Request, response: Response): Promise<void> {
  if (!env.brevoSmtpLogin || !env.brevoSmtpKey || !env.brevoSenderEmail) {
    throw new HttpError(503, 'Team sign-in is temporarily unavailable. Please contact Dhanvia.')
  }
  const input = teamOtpRequestSchema.parse(request.body)
  const previous = await TeamOtpModel.findOne({ email: input.email })
  if (previous && Date.now() - previous.createdAt.getTime() < 60_000) {
    throw new HttpError(429, 'Please wait one minute before requesting another code.')
  }

  const code = String(randomInt(100_000, 1_000_000))
  const salt = randomBytes(16).toString('hex')
  await TeamOtpModel.findOneAndUpdate(
    { email: input.email },
    {
      $set: {
        ...input,
        phone: `+91${input.phone}`,
        codeHash: hashOtp(code, salt),
        salt,
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_LIFETIME_MS),
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  )

  const transporter = nodemailer.createTransport({
    host: env.brevoSmtpHost,
    port: env.brevoSmtpPort,
    secure: env.brevoSmtpPort === 465,
    requireTLS: env.brevoSmtpPort === 587,
    auth: { user: env.brevoSmtpLogin, pass: env.brevoSmtpKey },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  })

  try {
    await transporter.sendMail({
      from: { name: 'Dhanvia', address: env.brevoSenderEmail },
      to: { name: input.name, address: input.email },
      subject: 'Your Dhanvia team sign-in code',
      text: `Your Dhanvia sign-in code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `<p>Your Dhanvia sign-in code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>`,
    })
  } catch (error) {
    await TeamOtpModel.deleteOne({ email: input.email })
    const errorCode = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
    const responseCode = error instanceof Error && 'responseCode' in error && typeof error.responseCode === 'number'
      ? error.responseCode
      : undefined
    logger.warn('Brevo OTP request failed', {
      requestId: request.id,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorCode,
      responseCode,
    })
    throw new HttpError(502, 'Could not send your sign-in email. Please try again later.')
  } finally {
    transporter.close()
  }

  response.json({ message: 'A sign-in code has been sent to your Gmail address.' })
}

export async function verifyTeamOtp(request: Request, response: Response): Promise<void> {
  const input = teamOtpVerifySchema.parse(request.body)
  const challenge = await TeamOtpModel.findOne({ email: input.email })
  if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5) {
    throw new HttpError(400, 'This code has expired. Request a new one.')
  }

  const expected = Buffer.from(challenge.codeHash, 'hex')
  const received = Buffer.from(hashOtp(input.code, challenge.salt), 'hex')
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    challenge.attempts += 1
    await challenge.save()
    throw new HttpError(400, challenge.attempts >= 5 ? 'Too many incorrect codes. Request a new one.' : 'That code is not correct.')
  }

  await TeamOtpModel.deleteOne({ _id: challenge._id })
  const member = await TeamMemberModel.findOneAndUpdate(
    { email: input.email },
    { $set: { name: challenge.name, phone: challenge.phone } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  )
  await TeamSessionModel.deleteMany({ member: member._id })
  await createTeamSession(response, member._id)
  response.json({
    member: { name: member.name, email: member.email, phone: member.phone },
  })
}

export async function getTeamSession(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  response.json({ member: { name: member.name, email: member.email, phone: member.phone } })
}

export async function logoutTeam(request: Request, response: Response): Promise<void> {
  await destroyTeamSession(request, response)
  response.status(204).end()
}

export async function listTeamLeads(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const items = await LeadModel.find({ teamMember: member._id })
    .select('leadId name phone email service source stage status createdAt')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()
  const documents = await LeadDocumentModel.aggregate([
    { $match: { lead: { $in: items.map(({ _id }) => _id) } } },
    { $group: { _id: '$lead', count: { $sum: 1 } } },
  ])
  const documentCounts = new Map(documents.map((item) => [String(item._id), item.count as number]))
  response.json({
    items: items.map((item) => ({ ...item, documentCount: documentCounts.get(String(item._id)) ?? 0 })),
  })
}

export async function createTeamLead(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const input = teamLeadSchema.parse(request.body)
  const files = (request.files ?? []) as Express.Multer.File[]
  if (files.some((file) => !allowedUploadTypes.has(file.mimetype))) {
    throw new HttpError(400, 'Only PDF, image, Word, or Excel files are allowed.')
  }

  const { lead } = await createLead({
    name: input.name,
    phone: `+91${input.phone}`,
    callingCode: '+91',
    email: input.email,
    service: input.loanType,
    source: 'Team referral',
    sourceDetail: `Partner referral · ${member.name} (${member.email})`,
    teamMember: member._id,
    loanAmount: input.loanAmount,
    city: input.city,
    notes: input.notes,
  }, { id: null, origin: 'website' }, { allowDuplicate: true })

  const storage = bucket()
  for (const file of files) {
    const upload = storage.openUploadStream(file.originalname, {
      metadata: { contentType: file.mimetype, lead: lead._id, teamMember: member._id },
    })
    await new Promise<void>((resolve, reject) => {
      Readable.from(file.buffer).pipe(upload).on('finish', resolve).on('error', reject)
    })
    await LeadDocumentModel.create({
      lead: lead._id,
      customer: lead.customer,
      name: file.originalname,
      required: false,
      status: 'received',
      notes: `Uploaded by team partner ${member.name}`,
      file: {
        fileId: upload.id,
        filename: file.originalname,
        contentType: file.mimetype,
        size: file.size,
        uploadedAt: new Date(),
      },
    })
  }

  response.status(201).json({
    lead: { id: lead._id, leadId: lead.leadId, name: lead.name, service: lead.service },
    message: 'Lead sent to Dhanvia. You can follow its progress below.',
  })
}
