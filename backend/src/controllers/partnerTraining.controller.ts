import type { Request, Response } from 'express'
import mongoose, { mongo, type Types } from 'mongoose'
import { basename } from 'node:path'
import { Readable } from 'node:stream'
import { getYouTubeVideoId } from '../domain/partnerTraining.js'
import { createTrainingGuidePdf } from '../domain/partnerTrainingPdf.js'
import { currentTeamMember } from '../middleware/teamAuth.js'
import { currentUser } from '../middleware/auth.js'
import { HttpError } from '../middleware/errorHandler.js'
import { PartnerTrainingModel, type PartnerTrainingFile, type PartnerTrainingKind, type PartnerTrainingRecord } from '../models/partnerTraining.model.js'
import { partnerTrainingArchiveSchema, partnerTrainingInputSchema } from '../validation/partnerTraining.js'

const seedKey = 'partner-lead-intro'
const guideSeedKey = 'partner-lead-submission-guide'

function bucket() {
  if (!mongoose.connection.db) throw new HttpError(503, 'Database unavailable')
  return new mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'partnerTrainingFiles' })
}

async function ensureInitialTraining(): Promise<void> {
  try {
    await PartnerTrainingModel.updateOne(
      { systemKey: seedKey },
      {
        $setOnInsert: {
          title: 'How to add a partner lead',
          description: 'Watch this video as an introduction to submitting a customer lead from the partner portal.',
          kind: 'video',
          videoUrl: 'https://www.youtube.com/embed/Rf1AuLpZxzk?si=dsIeBaHxg26zF1Yq',
          body: '',
          steps: [],
          published: true,
          archived: false,
          sortOrder: 0,
          systemKey: seedKey,
        },
      },
      { upsert: true },
    )
    await PartnerTrainingModel.updateOne(
      { systemKey: guideSeedKey },
      {
        $setOnInsert: {
          title: 'How to find and submit a lead',
          description: 'Find the partner lead form and learn what information to collect for home, personal, and business loan referrals.',
          kind: 'guide',
          videoUrl: null,
          body: [
            'Find the form: sign in to the partner portal and choose Submit a lead from the sidebar. Select the customer’s loan type to open the matching form. You can also use Submit a lead from the dashboard.',
            '',
            'Before you start: get the customer’s permission to share their information. Enter accurate contact details, loan amount, and city. The form shows the current document checklist for the selected loan; upload only documents the customer has agreed to share.',
            '',
            'Home loan: ask about the requested amount and tenure, property city and status, applicant type, monthly income, employment or business details, and existing monthly EMIs. Add property and income details when the form asks for them.',
            '',
            'Personal loan: collect the requested amount and tenure, monthly income, employment type, employer or business details, work experience, and existing EMIs. Complete the applicant and income fields shown in the form.',
            '',
            'Business loan: collect the requested amount and purpose, business type and industry, years in operation, turnover or revenue, profitability, and existing obligations. Add the business and income details requested by the form; requirements can vary, so do not promise approval or a specific lender outcome.',
            '',
            'After submission: open My leads to check progress and respond to updates. Use the loan calculator or eligibility checker only for estimates; submit the customer referral through the lead form.',
          ].join('\n'),
          steps: [
            'Sign in to your partner account. If your account is awaiting approval, you can still review this guide; lead submission becomes available after approval.',
            'Choose Submit a lead in the sidebar or on the dashboard.',
            'Select Home Loan, Personal Loan, or Business Loan and fill in the customer’s contact details.',
            'Complete the loan-specific questions shown on the form, including requested amount and relevant income, property, employment, or business information.',
            'Review the document checklist. Upload clear, relevant documents only with the customer’s permission.',
            'Check the details for accuracy and submit the lead.',
            'Track the referral and any status updates in My leads and Notifications.',
          ],
          published: true,
          archived: false,
          sortOrder: 1,
          systemKey: guideSeedKey,
        },
      },
      { upsert: true },
    )
  } catch (error) {
    if (error instanceof mongo.MongoServerError && error.code === 11000) return
    throw error
  }
}

function serializeTraining(item: PartnerTrainingRecord & { _id: Types.ObjectId }) {
  return {
    id: item._id.toString(),
    title: item.title,
    description: item.description,
    kind: item.kind,
    videoUrl: item.videoUrl,
    videoId: getYouTubeVideoId(item.videoUrl),
    body: item.body,
    steps: item.steps,
    file: item.file ? { filename: item.file.filename, size: item.file.size } : null,
    published: item.published,
    archived: item.archived,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

function uploadPdf(file: Express.Multer.File, resourceId: Types.ObjectId): Promise<PartnerTrainingFile> {
  if (file.mimetype !== 'application/pdf' || !file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new HttpError(400, 'Upload a valid PDF file')
  }
  const filename = basename(file.originalname).replace(/[^\x20-\x7e]|["\\]/g, '_').slice(0, 160) || 'training-material.pdf'
  const upload = bucket().openUploadStream(filename, {
    metadata: { contentType: 'application/pdf', resourceId },
  })
  return new Promise((resolve, reject) => {
    Readable.from(file.buffer).pipe(upload)
      .on('finish', () => resolve({
        fileId: upload.id,
        filename,
        contentType: 'application/pdf',
        size: file.size,
      }))
      .on('error', reject)
  })
}

async function deletePdf(fileId: Types.ObjectId): Promise<void> {
  await bucket().delete(fileId)
}

function inputFor(request: Request) {
  return partnerTrainingInputSchema.parse(request.body)
}

function applyInput(
  item: InstanceType<typeof PartnerTrainingModel>,
  input: ReturnType<typeof inputFor>,
  file: Express.Multer.File | undefined,
): void {
  if (file && input.kind !== 'pdf') throw new HttpError(400, 'PDF files can only be attached to PDF materials')
  if (input.kind === 'pdf' && !file && !item.file) throw new HttpError(400, 'Upload a PDF file for this material')

  item.title = input.title
  item.description = input.description
  item.kind = input.kind as PartnerTrainingKind
  item.videoUrl = input.kind === 'video' ? input.videoUrl ?? null : null
  item.body = input.kind === 'guide' ? input.body : ''
  item.steps = input.kind === 'guide' ? input.steps : []
  item.published = input.published
  item.sortOrder = input.sortOrder
  if (input.kind !== 'pdf') item.file = null
}

export async function listPartnerTrainingAdmin(_request: Request, response: Response): Promise<void> {
  await ensureInitialTraining()
  const items = await PartnerTrainingModel.find().sort({ sortOrder: 1, createdAt: 1 }).lean()
  response.json({ items: items.map((item) => serializeTraining(item)) })
}

export async function createPartnerTraining(request: Request, response: Response): Promise<void> {
  const user = currentUser(request)
  const input = inputFor(request)
  const item = new PartnerTrainingModel({ createdBy: user._id, updatedBy: user._id })
  applyInput(item, input, request.file)
  if (request.file) item.file = await uploadPdf(request.file, item._id)
  try {
    await item.save()
  } catch (error) {
    if (item.file) await deletePdf(item.file.fileId)
    throw error
  }
  response.status(201).json({ item: serializeTraining(item.toObject()) })
}

export async function updatePartnerTraining(request: Request, response: Response): Promise<void> {
  const user = currentUser(request)
  const item = await PartnerTrainingModel.findById(request.params.id)
  if (!item) throw new HttpError(404, 'Training material not found')
  const input = inputFor(request)
  const previousFile = item.file
  applyInput(item, input, request.file)
  if (request.file) item.file = await uploadPdf(request.file, item._id)
  item.updatedBy = user._id
  try {
    await item.save()
  } catch (error) {
    if (request.file && item.file) await deletePdf(item.file.fileId)
    throw error
  }
  if (previousFile && previousFile.fileId.toString() !== item.file?.fileId.toString()) {
    await deletePdf(previousFile.fileId)
  }
  response.json({ item: serializeTraining(item.toObject()) })
}

export async function archivePartnerTraining(request: Request, response: Response): Promise<void> {
  const user = currentUser(request)
  const { archived } = partnerTrainingArchiveSchema.parse(request.body)
  const item = await PartnerTrainingModel.findByIdAndUpdate(
    request.params.id,
    { $set: { archived, updatedBy: user._id } },
    { new: true, runValidators: true },
  )
  if (!item) throw new HttpError(404, 'Training material not found')
  response.json({ item: serializeTraining(item.toObject()) })
}

export async function listTeamTraining(_request: Request, response: Response): Promise<void> {
  currentTeamMember(response)
  await ensureInitialTraining()
  const items = await PartnerTrainingModel.find({ published: true, archived: false })
    .sort({ sortOrder: 1, createdAt: 1 })
    .lean()
  response.json({ items: items.map((item) => serializeTraining(item)) })
}

export async function downloadTeamTrainingPdf(request: Request, response: Response): Promise<void> {
  currentTeamMember(response)
  const item = await PartnerTrainingModel.findOne({
    _id: request.params.id,
    kind: 'pdf',
    published: true,
    archived: false,
  }).select('file').lean()
  if (!item?.file) throw new HttpError(404, 'Published PDF material not found')

  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Content-Type', 'application/pdf')
  const asciiName = item.file.filename.replace(/[^\x20-\x7e]|["\\]/g, '_')
  response.setHeader('Content-Disposition', `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(item.file.filename)}`)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  const stream = bucket().openDownloadStream(item.file.fileId)
  stream.on('error', (error: Error) => {
    if (response.headersSent) response.destroy(error)
    else response.status(404).json({ error: 'Training PDF is unavailable' })
  })
  stream.pipe(response)
}

export async function downloadTeamTrainingGuidePdf(request: Request, response: Response): Promise<void> {
  currentTeamMember(response)
  const item = await PartnerTrainingModel.findOne({
    _id: request.params.id,
    kind: 'guide',
    published: true,
    archived: false,
  }).select('title description body steps').lean()
  if (!item) throw new HttpError(404, 'Published training guide not found')

  const pdf = createTrainingGuidePdf(item)
  const filename = `${item.title.replace(/[^A-Za-z0-9 -]/g, '').trim().replace(/\s+/g, '-') || 'partner-training-guide'}.pdf`
  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Content-Type', 'application/pdf')
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  response.setHeader('Content-Length', pdf.length)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.end(pdf)
}
