import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import mongoose, { mongo } from 'mongoose'
import nodemailer from 'nodemailer'
import { Readable } from 'node:stream'
import { env } from '../config/env.js'
import { currentUser } from '../middleware/auth.js'
import { HttpError } from '../middleware/errorHandler.js'
import { currentTeamMember, createTeamSession, destroyTeamSession, type TeamMember } from '../middleware/teamAuth.js'
import { LeadDocumentModel } from '../models/document.model.js'
import { LeadModel } from '../models/lead.model.js'
import { TeamOtpModel, TeamSessionModel } from '../models/teamAccess.model.js'
import { TeamMemberModel } from '../models/teamMember.model.js'
import { logActivity } from '../services/activity.js'
import { createLead } from '../services/leadLifecycle.js'
import { allowedUploadTypes } from './leadWorkspace.controller.js'
import { pageQuerySchema, teamLeadSchema, teamOtpRequestSchema, teamOtpVerifySchema } from '../validation/schemas.js'
import { logger } from '../utils/logger.js'
import { escapeRegex, paged } from './helpers.js'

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

export async function listTeamPartners(_request: Request, response: Response): Promise<void> {
  const items = await TeamMemberModel.find()
    .sort({ createdAt: -1 })
    .lean()
  const memberIds = items.map((member) => member._id)
  const counts = await LeadModel.aggregate([
    { $match: { teamMember: { $in: memberIds } } },
    { $group: { _id: '$teamMember', leadCount: { $sum: 1 } } },
  ])
  const countByMember = new Map(counts.map((item) => [String(item._id), item.leadCount as number]))
  response.json({
    items: items.map((member) => ({
      id: String(member._id),
      name: member.name,
      email: member.email,
      phone: member.phone,
      status: member.status ?? 'approved',
      approvedAt: member.approvedAt,
      rejectedAt: member.rejectedAt,
      rejectionReason: member.rejectionReason,
      leadCount: countByMember.get(String(member._id)) ?? 0,
      createdAt: member.createdAt,
    })),
  })
}

export async function listTeamPartnerLeads(request: Request, response: Response): Promise<void> {
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid partner id')
  const partner = await TeamMemberModel.findById(request.params.id).select('_id').lean()
  if (!partner) throw new HttpError(404, 'Partner account not found')
  const query = pageQuerySchema.parse(request.query)
  const filter: Record<string, unknown> = { teamMember: partner._id }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i')
    filter.$or = [
      { leadId: pattern },
      { name: pattern },
      { phone: pattern },
      { email: pattern },
      { service: pattern },
    ]
  }
  const [items, total] = await Promise.all([
    LeadModel.find(filter)
      .select('leadId name phone email service loanAmount stage status createdAt assignedTo')
      .populate('assignedTo', 'name employeeCode')
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    LeadModel.countDocuments(filter),
  ])
  response.json(paged(items, total, query.page, query.limit))
}

export async function approveTeamPartner(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid partner id')
  const member = await TeamMemberModel.findById(request.params.id)
  if (!member) throw new HttpError(404, 'Partner account not found')
  member.status = 'approved'
  member.approvedAt = new Date()
  member.approvedBy = actor._id
  member.rejectedAt = null
  member.rejectedBy = null
  member.rejectionReason = null
  await member.save()
  await logActivity({
    actor: actor._id,
    action: 'team_partner_approved',
    entityType: 'team_member',
    entityId: member._id,
    notes: member.name,
  })
  response.json({ message: `${member.name} approved. Their account is now active.` })
}

export async function rejectTeamPartner(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid partner id')
  const member = await TeamMemberModel.findById(request.params.id)
  if (!member) throw new HttpError(404, 'Partner account not found')
  const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim().slice(0, 500) : ''
  member.status = 'rejected'
  member.rejectedAt = new Date()
  member.rejectedBy = actor._id
  member.rejectionReason = reason || null
  await member.save()
  await logActivity({
    actor: actor._id,
    action: 'team_partner_rejected',
    entityType: 'team_member',
    entityId: member._id,
    notes: reason || member.name,
  })
  await TeamSessionModel.deleteMany({ member: member._id })
  response.json({ message: `${member.name} rejected.` })
}

export async function requestTeamOtp(request: Request, response: Response): Promise<void> {
  if (!env.brevoSmtpLogin || !env.brevoSmtpKey || !env.brevoSenderEmail) {
    throw new HttpError(503, 'Team sign-in is temporarily unavailable. Please contact Dhanvia.')
  }
  const input = teamOtpRequestSchema.parse(request.body)
  const existingMember = await TeamMemberModel.findOne({ email: input.email })
  if (input.mode === 'signup' && existingMember) {
    throw new HttpError(409, 'An account already exists for this Gmail. Use Sign in instead.')
  }
  if (input.mode === 'login' && !existingMember) {
    throw new HttpError(404, 'No partner account found for this Gmail. Create an account first.')
  }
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
        mode: input.mode,
        codeHash: hashOtp(code, salt),
        salt,
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_LIFETIME_MS),
        ...(input.mode === 'signup'
          ? { name: input.name, phone: `+91${input.phone}` }
          : {}),
      },
      ...(input.mode === 'login' ? { $unset: { name: '', phone: '' } } : {}),
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  )

  const transporter = nodemailer.createTransport({
    host: env.brevoSmtpHost,
    port: env.brevoSmtpPort,
    secure: env.brevoSmtpPort === 465,
    requireTLS: env.brevoSmtpPort === 587 || env.brevoSmtpPort === 2525,
    auth: { user: env.brevoSmtpLogin, pass: env.brevoSmtpKey },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  })

  try {
    await transporter.sendMail({
      from: { name: 'Dhanvia', address: env.brevoSenderEmail },
      to: { name: input.name ?? existingMember?.name ?? 'Dhanvia partner', address: input.email },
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
  let member = await TeamMemberModel.findOne({ email: input.email })
  if (challenge.mode === 'signup') {
    if (member) throw new HttpError(409, 'An account already exists for this Gmail. Use Sign in instead.')
    if (!challenge.name || !challenge.phone) throw new HttpError(400, 'Registration details are missing. Start again.')
    member = await TeamMemberModel.create({
      name: challenge.name,
      email: input.email,
      phone: challenge.phone,
      status: 'pending',
    })
  } else {
    if (!member) throw new HttpError(404, 'Partner account not found. Create an account first.')
    if (!member.status) {
      member.status = 'approved'
      await member.save()
    }
  }
  await TeamSessionModel.deleteMany({ member: member._id })
  await createTeamSession(response, member._id)
  response.json({
    member: { name: member.name, email: member.email, phone: member.phone, status: member.status },
  })
}

export async function getTeamSession(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  response.json({ member: { name: member.name, email: member.email, phone: member.phone, status: member.status } })
}

export async function logoutTeam(request: Request, response: Response): Promise<void> {
  await destroyTeamSession(request, response)
  response.status(204).end()
}

export async function listTeamLeads(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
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
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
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
