import type { Request, Response } from 'express'
import mongoose, { mongo, type Types } from 'mongoose'
import { Readable } from 'node:stream'
import { env } from '../config/env.js'
import {
  canWithdrawTeamLead,
  getTeamLeadTrackingUpdateError,
  type TeamLeadTrackingStatus,
} from '../domain/teamLeadTracking.js'
import { getTeamPartnerAadhaarMode, isTeamPartnerProfileComplete } from '../domain/teamPartnerProfile.js'
import { currentUser } from '../middleware/auth.js'
import { HttpError } from '../middleware/errorHandler.js'
import { currentTeamMember, createTeamSession, destroyTeamSession, type TeamMember } from '../middleware/teamAuth.js'
import { LeadDocumentModel } from '../models/document.model.js'
import { LeadModel, type LeadDocument } from '../models/lead.model.js'
import { TeamCommissionModel } from '../models/teamCommission.model.js'
import { TeamLeadTrackingModel } from '../models/teamLeadTracking.model.js'
import { TeamPartnerNotificationModel } from '../models/teamPartnerNotification.model.js'
import { TeamSessionModel } from '../models/teamAccess.model.js'
import { TeamMemberModel } from '../models/teamMember.model.js'
import { logActivity } from '../services/activity.js'
import { getFirebaseAdminAuth } from '../services/firebaseAdmin.js'
import { createLead } from '../services/leadLifecycle.js'
import { calculateTeamCommission, summarizeTeamCommissions, TEAM_COMMISSION_RATE } from '../services/teamCommissions.js'
import { sendTeamEmail } from '../services/teamEmail.js'
import { recordTeamLeadTrackingUpdate } from '../services/teamLeadTracking.js'
import {
  decryptTeamPartnerValue,
  decryptTeamProfileFile,
  encryptTeamAadhaarNumber,
  encryptTeamPartnerValue,
  encryptTeamProfileFile,
} from '../utils/payoutCrypto.js'
import {
  pageQuerySchema,
  teamCommissionPayoutSchema,
  teamCommissionRejectionSchema,
  teamCommissionVerificationSchema,
  teamLeadSchema,
  teamLeadTrackingUpdateSchema,
  teamGoogleAuthSchema,
  teamPartnerMessageSchema,
  teamPartnerProfileSchema,
  teamPayoutDetailsSchema,
  updateTeamLeadSchema,
} from '../validation/schemas.js'
import { escapeRegex, paged } from './helpers.js'

const allowedTeamDocumentTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
const allowedTeamImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
const profileReminderClaimLifetimeMs = 15 * 60 * 1000

type TeamProfileFile = {
  fileId: Types.ObjectId
  filename: string
  contentType: string
  size: number
}

type TeamProfileMember = {
  _id: Types.ObjectId
  name: string
  email: string
  phone: string
  state?: string
  district?: string
  aadhaarNumberEncrypted?: string | null
  status: 'pending' | 'approved' | 'rejected'
  profilePhoto?: TeamProfileFile | null
  aadhaarPdf?: TeamProfileFile | null
  aadhaarFront?: TeamProfileFile | null
  aadhaarBack?: TeamProfileFile | null
  profileReminderClaimedAt?: Date | null
  profileReminderEmailAttemptedAt?: Date | null
  profileReminderSentAt?: Date | null
}

interface TeamPayoutDetails {
  beneficiaryName: string
  accountNumber: string
  bankName: string
  ifsc: string
  accountType: 'savings' | 'current'
  branch?: string
  upiId?: string
}

function payoutEncryptionKey(): Buffer {
  if (!env.teamPayoutEncryptionKey) {
    throw new HttpError(503, 'Payout encryption is not configured. Please contact the system administrator.')
  }
  return Buffer.from(env.teamPayoutEncryptionKey, 'hex')
}

function profileEncryptionKey(): Buffer {
  if (!env.teamPayoutEncryptionKey) {
    throw new HttpError(503, 'Secure partner profile storage is not configured. Please contact the system administrator.')
  }
  return Buffer.from(env.teamPayoutEncryptionKey, 'hex')
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount)
}

function defaultTrackingStatus(leadStatus: string, hasCommission: boolean): TeamLeadTrackingStatus {
  if (hasCommission) return 'commission_earned'
  return leadStatus === 'completed' ? 'loan_disbursed' : 'verification_pending'
}

function trackingResponse(
  tracking: {
    status: TeamLeadTrackingStatus
    updates: Array<{ status: TeamLeadTrackingStatus; remark?: string; createdAt: Date }>
    withdrawnAt?: Date | null
    withdrawalReason?: string
  } | undefined,
  fallbackStatus: TeamLeadTrackingStatus,
) {
  return {
    status: tracking?.status ?? fallbackStatus,
    withdrawnAt: tracking?.withdrawnAt ?? null,
    withdrawalReason: tracking?.withdrawalReason ?? '',
    updates: (tracking?.updates ?? []).map((update) => ({
      status: update.status,
      remark: update.remark ?? '',
      createdAt: update.createdAt,
    })),
  }
}

function bucket() {
  if (!mongoose.connection.db) throw new HttpError(503, 'Database unavailable')
  return new mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'documents' })
}

function getMember(response: Response): TeamMember {
  return currentTeamMember(response)
}

async function loadTeamProfileMember(memberId: Types.ObjectId) {
  return TeamMemberModel.findById(memberId)
    .select('+profilePhoto +aadhaarPdf +aadhaarFront +aadhaarBack +aadhaarNumberEncrypted +profileReminderClaimedAt +profileReminderEmailAttemptedAt +profileReminderSentAt')
    .exec()
}

function teamMemberResponse(member: TeamProfileMember, profileReminderEmailSent?: boolean) {
  const profile = {
    profileComplete: isTeamPartnerProfileComplete(member),
    profilePhotoUploaded: Boolean(member.profilePhoto),
    aadhaarDocumentMode: getTeamPartnerAadhaarMode(member),
    aadhaarPdfUploaded: Boolean(member.aadhaarPdf),
    aadhaarFrontUploaded: Boolean(member.aadhaarFront),
    aadhaarBackUploaded: Boolean(member.aadhaarBack),
  }
  return {
    name: member.name,
    email: member.email,
    phone: member.phone,
    state: member.state ?? '',
    district: member.district ?? '',
    status: member.status,
    ...profile,
    aadhaarNumberSaved: Boolean(member.aadhaarNumberEncrypted),
    ...(profileReminderEmailSent === undefined ? {} : { profileReminderEmailSent }),
  }
}

async function ensureIncompleteProfileReminder(memberId: Types.ObjectId, requestId: string): Promise<boolean | undefined> {
  const member = await loadTeamProfileMember(memberId)
  if (!member) throw new HttpError(404, 'Partner account not found')
  if (isTeamPartnerProfileComplete(member) || member.profileReminderEmailAttemptedAt) return undefined

  const now = new Date()
  const claim = await TeamMemberModel.findOneAndUpdate(
    {
      _id: memberId,
      profileReminderEmailAttemptedAt: null,
      $or: [
        { profileReminderClaimedAt: null },
        { profileReminderClaimedAt: { $lt: new Date(now.getTime() - profileReminderClaimLifetimeMs) } },
      ],
    },
    { $set: { profileReminderClaimedAt: now } },
    { new: true },
  ).select('_id')
  if (!claim) return undefined

  try {
    await TeamPartnerNotificationModel.updateOne(
      { teamMember: memberId, kind: 'profile_reminder' },
      {
        $setOnInsert: {
          teamMember: memberId,
          kind: 'profile_reminder',
          lead: null,
          status: null,
          title: 'Complete your partner profile',
          message: 'Complete your name, mobile, state and district, Aadhaar number, profile photo, and Aadhaar document in Account before submitting a lead.',
          readAt: null,
        },
      },
      { upsert: true, setDefaultsOnInsert: true },
    )
    await TeamMemberModel.updateOne(
      { _id: memberId, profileReminderClaimedAt: now },
      { $set: { profileReminderEmailAttemptedAt: new Date() } },
    )
    try {
      await sendTeamEmail({
        to: member.email,
        name: member.name,
        subject: 'Complete your Dhanvia partner profile',
        text: 'Your Dhanvia partner profile is incomplete. Sign in and complete your name, mobile number, state and district, Aadhaar number, profile photo, and Aadhaar document in the Account section before submitting a lead.',
        failureMessage: 'The in-app profile reminder was saved, but the email could not be sent.',
        requestId,
      })
    } catch (error) {
      await TeamMemberModel.updateOne(
        { _id: memberId, profileReminderClaimedAt: now },
        { $unset: { profileReminderClaimedAt: 1 } },
      )
      if (error instanceof HttpError) return false
      throw error
    }
    await TeamMemberModel.updateOne(
      { _id: memberId, profileReminderClaimedAt: now },
      {
        $set: { profileReminderSentAt: new Date() },
        $unset: { profileReminderClaimedAt: 1 },
      },
    )
    return true
  } catch (error) {
    await TeamMemberModel.updateOne(
      { _id: memberId, profileReminderClaimedAt: now },
      { $unset: { profileReminderClaimedAt: 1 } },
    )
    throw error
  }
}

function parseDocumentMetadata(value: unknown, expectedCount: number, label: string): string[] {
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value) as unknown
    } catch {
      throw new HttpError(400, `Invalid ${label} data.`)
    }
  }
  if (
    !Array.isArray(parsed)
    || parsed.length !== expectedCount
    || !parsed.every((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 160)
  ) {
    throw new HttpError(400, `Invalid ${label} data.`)
  }
  return parsed
}

async function uploadEncryptedTeamProfileFile(
  memberId: Types.ObjectId,
  file: Express.Multer.File,
  purpose: string,
  filename: string,
): Promise<TeamProfileFile> {
  const storage = bucket()
  const encrypted = encryptTeamProfileFile(file.buffer, profileEncryptionKey(), String(memberId))
  const upload = storage.openUploadStream(filename, {
    metadata: { contentType: file.mimetype, teamMember: memberId, purpose, encrypted: true },
  })
  try {
    await new Promise<void>((resolve, reject) => {
      Readable.from([encrypted]).pipe(upload).on('finish', resolve).on('error', reject)
    })
  } catch (error) {
    await storage.delete(upload.id)
    throw error
  }
  return {
    fileId: upload.id,
    filename,
    contentType: file.mimetype,
    size: file.size,
  }
}

function uploadedProfileFiles(request: Request): Record<string, Express.Multer.File | undefined> {
  const files = request.files as Record<string, Express.Multer.File[]> | undefined
  return {
    profilePhoto: files?.profilePhoto?.[0],
    aadhaarPdf: files?.aadhaarPdf?.[0],
    aadhaarFront: files?.aadhaarFront?.[0],
    aadhaarBack: files?.aadhaarBack?.[0],
  }
}

async function saveTeamDocuments(
  request: Request,
  lead: LeadDocument,
  member: TeamMember,
  files: Express.Multer.File[],
): Promise<void> {
  if (files.some((file) => !allowedTeamDocumentTypes.has(file.mimetype))) {
    throw new HttpError(400, 'Upload PDF or image files only.')
  }
  const keys = parseDocumentMetadata(request.body.documentKeys ?? '[]', files.length, 'document checklist')
  const labels = parseDocumentMetadata(request.body.documentLabels ?? '[]', files.length, 'document label')
  if (!files.length) return

  const storage = bucket()
  for (const [index, file] of files.entries()) {
    const encrypted = encryptTeamProfileFile(file.buffer, profileEncryptionKey(), String(member._id), 'lead-documents')
    const upload = storage.openUploadStream(file.originalname, {
      metadata: { contentType: file.mimetype, lead: lead._id, teamMember: member._id, encrypted: true },
    })
    await new Promise<void>((resolve, reject) => {
      Readable.from([encrypted]).pipe(upload).on('finish', resolve).on('error', reject)
    })
    await LeadDocumentModel.create({
      lead: lead._id,
      customer: lead.customer,
      name: labels[index],
      required: false,
      status: 'received',
      notes: `team-document:${keys[index]}`,
      file: {
        fileId: upload.id,
        filename: file.originalname,
        contentType: file.mimetype,
        size: file.size,
        uploadedAt: new Date(),
      },
    })
  }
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
  const [trackingRecords, commissionRecords] = await Promise.all([
    TeamLeadTrackingModel.find({ teamMember: partner._id, lead: { $in: items.map((item) => item._id) } }).lean(),
    TeamCommissionModel.find({ teamMember: partner._id, lead: { $in: items.map((item) => item._id) } }).select('lead').lean(),
  ])
  const trackingByLead = new Map(trackingRecords.map((record) => [String(record.lead), record]))
  const commissionLeadIds = new Set(commissionRecords.map((commission) => String(commission.lead)))
  response.json(paged(items.map((item) => ({
    ...item,
    tracking: trackingResponse(
      trackingByLead.get(String(item._id)),
      defaultTrackingStatus(item.status, commissionLeadIds.has(String(item._id))),
    ),
  })), total, query.page, query.limit))
}

export async function listTeamPartnerCommissions(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid partner id')
  const partner = await TeamMemberModel.findById(request.params.id)
    .select('+payoutDetailsEncrypted payoutDetailsUpdatedAt')
    .lean()
  if (!partner) throw new HttpError(404, 'Partner account not found')

  const commissions = await TeamCommissionModel.find({ teamMember: partner._id }).sort({ createdAt: -1 }).lean()
  const leads = await LeadModel.find({
    _id: { $in: commissions.map((commission) => commission.lead) },
    teamMember: partner._id,
  })
    .select('leadId name service status')
    .lean()
  const leadsById = new Map(leads.map((lead) => [String(lead._id), lead]))

  let payoutDetails: TeamPayoutDetails | null = null
  if (partner.payoutDetailsEncrypted) {
    payoutDetails = decryptTeamPartnerValue<TeamPayoutDetails>(
      partner.payoutDetailsEncrypted,
      payoutEncryptionKey(),
      String(partner._id),
      'payout-details',
    )
    await logActivity({
      actor: actor._id,
      action: 'team_payout_details_viewed',
      entityType: 'team_member',
      entityId: partner._id,
      notes: 'Authorized admin viewed partner payout details',
    })
  }

  response.json({
    payoutDetails,
    payoutDetailsUpdatedAt: partner.payoutDetailsUpdatedAt,
    commissions: commissions.map((commission) => ({
      id: String(commission._id),
      lead: leadsById.get(String(commission.lead)) ?? null,
      disbursedAmount: commission.disbursedAmount,
      commissionRate: commission.commissionRate,
      commissionAmount: commission.commissionAmount,
      status: commission.status,
      verifiedAt: commission.verifiedAt,
      approvedAt: commission.approvedAt,
      rejectedAt: commission.rejectedAt,
      rejectionReason: commission.rejectionReason,
      paidAt: commission.paidAt,
      paymentReference: commission.paymentReference,
    })),
  })
}

export async function verifyTeamPartnerCommission(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.leadId)) {
    throw new HttpError(400, 'Invalid partner or lead id')
  }
  const input = teamCommissionVerificationSchema.parse(request.body)
  const [partner, lead] = await Promise.all([
    TeamMemberModel.findById(request.params.id).select('+payoutDetailsEncrypted'),
    LeadModel.findOne({ _id: request.params.leadId, teamMember: request.params.id }),
  ])
  if (!partner) throw new HttpError(404, 'Partner account not found')
  if (!lead) throw new HttpError(404, 'Partner lead not found')
  if (lead.status !== 'completed') {
    throw new HttpError(409, 'Only leads marked completed can be verified for commission.')
  }

  let commission = await TeamCommissionModel.findOne({ lead: lead._id, teamMember: partner._id })
  if (commission?.status === 'paid') {
    throw new HttpError(409, 'This commission has already been paid and cannot be changed.')
  }
  const previousAmount = commission?.commissionAmount
  const now = new Date()
  const status = 'pending_approval'
  if (commission) {
    const updatedCommission = await TeamCommissionModel.findOneAndUpdate(
      { _id: commission._id, teamMember: partner._id, status: { $ne: 'paid' } },
      {
        $set: {
          teamMember: partner._id,
          disbursedAmount: input.disbursedAmount,
          commissionRate: TEAM_COMMISSION_RATE,
          commissionAmount: calculateTeamCommission(input.disbursedAmount),
          status,
          verifiedAt: now,
          verifiedBy: actor._id,
          approvedAt: null,
          approvedBy: null,
          rejectedAt: null,
          rejectedBy: null,
          rejectionReason: null,
        },
      },
      { new: true },
    )
    if (!updatedCommission) throw new HttpError(409, 'This commission has already been paid and cannot be changed.')
    commission = updatedCommission
  } else {
    commission = await TeamCommissionModel.create({
      lead: lead._id,
      teamMember: partner._id,
      disbursedAmount: input.disbursedAmount,
      commissionRate: TEAM_COMMISSION_RATE,
      commissionAmount: calculateTeamCommission(input.disbursedAmount),
      status,
      verifiedAt: now,
      verifiedBy: actor._id,
    })
  }

  await logActivity({
    lead: lead._id,
    customer: lead.customer,
    actor: actor._id,
    action: 'team_commission_verified',
    entityType: 'team_commission',
    entityId: commission._id,
    previousValue: previousAmount,
    newValue: commission.commissionAmount,
    notes: `Verified ${formatInr(input.disbursedAmount)} disbursed; commission ${formatInr(commission.commissionAmount)}`,
  })
  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: lead._id,
    leadReference: lead.leadId,
    status: 'loan_disbursed',
    remark: input.remark,
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    notifyByEmail: false,
    emailText: `Your referral ${lead.leadId} has been successfully disbursed. Verified total loan amount: ${formatInr(input.disbursedAmount)}.${input.remark ? ` Admin update: ${input.remark}` : ''}`,
  })
  const commissionRemark = `Your ${TEAM_COMMISSION_RATE}% commission (${formatInr(commission.commissionAmount)}) has been calculated and is pending admin approval. ${partner.payoutDetailsEncrypted ? 'Your payment details are already on file.' : 'Please add your bank details securely in the Earnings section while the commission is reviewed.'}`
  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: lead._id,
    leadReference: lead.leadId,
    status: 'commission_earned',
    remark: commissionRemark,
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    notifyByEmail: false,
    emailText: `${lead.leadId}: Commission earned. ${commissionRemark}`,
  })
  const emailResults = await Promise.allSettled([
    sendTeamEmail({
      to: partner.email,
      name: partner.name,
      subject: 'Your Dhanvia referral loan has been disbursed',
      text: `Your referral ${lead.leadId} has been successfully disbursed. Verified total loan amount: ${formatInr(input.disbursedAmount)}.${input.remark ? ` Admin update: ${input.remark}` : ''}`,
      failureMessage: 'The commission and lead updates are saved, but a partner notification email failed.',
      requestId: request.id,
    }),
    sendTeamEmail({
      to: partner.email,
      name: partner.name,
      subject: 'Your Dhanvia referral commission is earned',
      text: `${lead.leadId}: Commission earned. ${commissionRemark}`,
      failureMessage: 'The commission and lead updates are saved, but a partner notification email failed.',
      requestId: request.id,
    }),
  ])
  const emailFailure = emailResults.find((result) => result.status === 'rejected')
  if (emailFailure?.status === 'rejected') throw emailFailure.reason
  response.json({ message: 'Commission verified and partner notified.' })
}

export async function updateTeamPartnerLeadTracking(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.leadId)) {
    throw new HttpError(400, 'Invalid partner or lead id')
  }
  const input = teamLeadTrackingUpdateSchema.parse(request.body)
  const [partner, lead] = await Promise.all([
    TeamMemberModel.findById(request.params.id).select('name email'),
    LeadModel.findOne({ _id: request.params.leadId, teamMember: request.params.id }).select('leadId status archived'),
  ])
  if (!partner) throw new HttpError(404, 'Partner account not found')
  if (!lead) throw new HttpError(404, 'Partner lead not found')
  if (lead.archived) throw new HttpError(409, 'This partner lead has been archived.')

  const existingTracking = await TeamLeadTrackingModel.findOne({ teamMember: partner._id, lead: lead._id })
    .select('status withdrawnAt')
    .lean()
  if (existingTracking?.withdrawnAt) throw new HttpError(409, 'This partner referral has been withdrawn.')
  const hasCommission = await TeamCommissionModel.exists({ teamMember: partner._id, lead: lead._id })
  const currentStatus = existingTracking?.status ?? defaultTrackingStatus(lead.status, Boolean(hasCommission))
  const updateError = getTeamLeadTrackingUpdateError(currentStatus, input.status, Boolean(hasCommission), input.remark ?? '')
  if (updateError) throw new HttpError(updateError.status, updateError.message)

  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: lead._id,
    leadReference: lead.leadId,
    status: input.status,
    remark: input.remark,
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    fallbackFromStatus: currentStatus,
  })
  await logActivity({
    lead: lead._id,
    actor: actor._id,
    action: 'team_lead_tracking_updated',
    entityType: 'lead',
    entityId: lead._id,
    previousValue: currentStatus,
    newValue: input.status,
    notes: input.remark,
  })
  response.json({ message: 'Partner lead status updated and partner notified.' })
}

export async function approveTeamPartnerCommission(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.commissionId)) {
    throw new HttpError(400, 'Invalid partner or commission id')
  }
  const partner = await TeamMemberModel.findById(request.params.id).select('+payoutDetailsEncrypted')
  if (!partner) throw new HttpError(404, 'Partner account not found')
  const approvedAt = new Date()
  const status = partner.payoutDetailsEncrypted ? 'ready_for_payout' : 'awaiting_bank_details'
  const commission = await TeamCommissionModel.findOneAndUpdate(
    { _id: request.params.commissionId, teamMember: partner._id, status: 'pending_approval' },
    { $set: { status, approvedAt, approvedBy: actor._id, rejectedAt: null, rejectedBy: null, rejectionReason: null } },
    { new: true },
  )
  if (!commission) {
    const exists = await TeamCommissionModel.exists({ _id: request.params.commissionId, teamMember: partner._id })
    if (!exists) throw new HttpError(404, 'Commission record not found')
    throw new HttpError(409, 'Only commissions pending approval can be approved.')
  }
  await logActivity({
    lead: commission.lead,
    actor: actor._id,
    action: 'team_commission_approved',
    entityType: 'team_commission',
    entityId: commission._id,
    newValue: commission.commissionAmount,
    notes: `Approved ${formatInr(commission.commissionAmount)} commission`,
  })
  const lead = await LeadModel.findOne({ _id: commission.lead, teamMember: partner._id }).select('leadId').lean()
  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: commission.lead,
    leadReference: lead?.leadId ?? 'Referral',
    status: 'commission_earned',
    remark: 'Your commission has been approved and is ready for payout processing.',
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    notifyByEmail: false,
    fallbackFromStatus: 'commission_earned',
  })
  await sendTeamEmail({
    to: partner.email,
    name: partner.name,
    subject: 'Your Dhanvia referral commission is approved',
    text: `Your ${TEAM_COMMISSION_RATE}% referral commission of ${formatInr(commission.commissionAmount)} has been approved. ${status === 'awaiting_bank_details' ? 'Please sign in to your Dhanvia partner portal and open Earnings to securely add your bank details so payment can be processed.' : 'Your payment details are on file and this commission is ready for payout.'}`,
    failureMessage: 'The commission was approved, but the partner notification email failed. Send a follow-up email if needed.',
    requestId: request.id,
  })
  response.json({ message: 'Commission approved and partner notified.' })
}

export async function rejectTeamPartnerCommission(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.commissionId)) {
    throw new HttpError(400, 'Invalid partner or commission id')
  }
  const input = teamCommissionRejectionSchema.parse(request.body)
  const partner = await TeamMemberModel.findById(request.params.id).select('name email')
  if (!partner) throw new HttpError(404, 'Partner account not found')
  const commission = await TeamCommissionModel.findOneAndUpdate(
    { _id: request.params.commissionId, teamMember: partner._id, status: 'pending_approval' },
    {
      $set: {
        status: 'rejected',
        rejectedAt: new Date(),
        rejectedBy: actor._id,
        rejectionReason: input.reason,
        approvedAt: null,
        approvedBy: null,
      },
    },
    { new: true },
  )
  if (!commission) {
    const exists = await TeamCommissionModel.exists({ _id: request.params.commissionId, teamMember: partner._id })
    if (!exists) throw new HttpError(404, 'Commission record not found')
    throw new HttpError(409, 'Only commissions pending approval can be rejected.')
  }
  await logActivity({
    lead: commission.lead,
    actor: actor._id,
    action: 'team_commission_rejected',
    entityType: 'team_commission',
    entityId: commission._id,
    previousValue: commission.commissionAmount,
    notes: `Rejected commission: ${input.reason}`,
  })
  const lead = await LeadModel.findOne({ _id: commission.lead, teamMember: partner._id }).select('leadId').lean()
  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: commission.lead,
    leadReference: lead?.leadId ?? 'Referral',
    status: 'commission_earned',
    remark: `The commission was rejected. Reason: ${input.reason}`,
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    notifyByEmail: false,
    fallbackFromStatus: 'commission_earned',
  })
  await sendTeamEmail({
    to: partner.email,
    name: partner.name,
    subject: 'Update on your Dhanvia referral commission',
    text: `Your referral commission of ${formatInr(commission.commissionAmount)} was not approved. Reason: ${input.reason}. Contact Dhanvia support if you believe this needs review.`,
    failureMessage: 'The commission was rejected, but the partner notification email failed. Send a follow-up email if needed.',
    requestId: request.id,
  })
  response.json({ message: 'Commission rejected and partner notified.' })
}

export async function payTeamPartnerCommission(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.commissionId)) {
    throw new HttpError(400, 'Invalid partner or commission id')
  }
  const input = teamCommissionPayoutSchema.parse(request.body)
  const partner = await TeamMemberModel.findById(request.params.id).select('+payoutDetailsEncrypted')
  if (!partner) throw new HttpError(404, 'Partner account not found')
  if (!partner.payoutDetailsEncrypted) throw new HttpError(409, 'Partner payment details have not been submitted.')
  const existingCommission = await TeamCommissionModel.findOne({ _id: request.params.commissionId, teamMember: partner._id })
  if (!existingCommission) throw new HttpError(404, 'Commission record not found')
  if (existingCommission.status !== 'ready_for_payout') throw new HttpError(409, 'This commission is not ready for payout.')
  const commission = await TeamCommissionModel.findOneAndUpdate(
    { _id: existingCommission._id, teamMember: partner._id, status: 'ready_for_payout' },
    { $set: { status: 'paid', paidAt: new Date(), paidBy: actor._id, paymentReference: input.paymentReference } },
    { new: true },
  )
  if (!commission) throw new HttpError(409, 'This commission has already been updated.')
  await logActivity({
    lead: commission.lead,
    actor: actor._id,
    action: 'team_commission_paid',
    entityType: 'team_commission',
    entityId: commission._id,
    newValue: commission.commissionAmount,
    notes: `Marked ${formatInr(commission.commissionAmount)} paid; reference ${input.paymentReference}`,
  })
  const lead = await LeadModel.findOne({ _id: commission.lead, teamMember: partner._id }).select('leadId').lean()
  await recordTeamLeadTrackingUpdate({
    teamMemberId: partner._id,
    leadId: commission.lead,
    leadReference: lead?.leadId ?? 'Referral',
    status: 'commission_earned',
    remark: `Your commission was paid. Payment reference: ${input.paymentReference}.`,
    updatedBy: actor._id,
    partnerName: partner.name,
    partnerEmail: partner.email,
    requestId: request.id,
    notifyByEmail: false,
    fallbackFromStatus: 'commission_earned',
  })
  await sendTeamEmail({
    to: partner.email,
    name: partner.name,
    subject: 'Your Dhanvia referral commission has been paid',
    text: `Your referral commission of ${formatInr(commission.commissionAmount)} has been marked as paid. Payment reference: ${input.paymentReference}.`,
    failureMessage: 'Payout was recorded, but the partner notification email failed. Refresh the commission record and send a follow-up email if needed.',
    requestId: request.id,
  })
  response.json({ message: 'Payout recorded and partner notified.' })
}

export async function sendTeamPartnerMessage(request: Request, response: Response): Promise<void> {
  const actor = currentUser(request)
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid partner id')
  const input = teamPartnerMessageSchema.parse(request.body)
  const partner = await TeamMemberModel.findById(request.params.id).select('name email')
  if (!partner) throw new HttpError(404, 'Partner account not found')
  await sendTeamEmail({
    to: partner.email,
    name: partner.name,
    subject: input.subject,
    text: input.message,
    requestId: request.id,
  })
  await logActivity({
    actor: actor._id,
    action: 'team_partner_email_sent',
    entityType: 'team_member',
    entityId: partner._id,
    notes: `Partner email sent: ${input.subject}`,
  })
  response.json({ message: 'Email sent to the partner.' })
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

export async function authenticateTeamWithGoogle(request: Request, response: Response): Promise<void> {
  const input = teamGoogleAuthSchema.parse(request.body)
  let identity
  try {
    // ID-token signature checks use Firebase's public certs; revocation lookups require service-account credentials.
    identity = await getFirebaseAdminAuth().verifyIdToken(input.idToken)
  } catch (caught) {
    const code = typeof caught === 'object' && caught !== null && 'code' in caught
      ? caught.code
      : undefined
    if (typeof code === 'string' && code.startsWith('auth/')) {
      throw new HttpError(401, 'Google sign-in could not be verified. Please sign in again.')
    }
    throw caught
  }

  if (identity.firebase?.sign_in_provider !== 'google.com' || identity.email_verified !== true) {
    throw new HttpError(401, 'Use a verified Google account to sign in.')
  }
  const email = identity.email?.trim().toLowerCase()
  if (!email || email !== input.email) {
    throw new HttpError(401, 'Google account details could not be verified. Please try again.')
  }

  let member = await TeamMemberModel.findOne({ email }).select('+firebaseUid')
  if (input.mode === 'signup') {
    if (member) throw new HttpError(409, 'A partner account already exists for this Gmail. Use Sign in instead.')
    if (!input.name || !input.phone) throw new HttpError(400, 'Registration details are missing. Start again.')
    try {
      member = await TeamMemberModel.create({
        name: input.name,
        email,
        phone: `+91${input.phone}`,
        firebaseUid: identity.uid,
        status: 'pending',
      })
    } catch (caught) {
      if (typeof caught === 'object' && caught !== null && 'code' in caught && caught.code === 11000) {
        throw new HttpError(409, 'This Google account is already linked to a partner account.')
      }
      throw caught
    }
  } else {
    if (!member) throw new HttpError(404, 'No partner account found for this Gmail. Create an account first.')
    if (member.firebaseUid && member.firebaseUid !== identity.uid) {
      throw new HttpError(401, 'This Google account is not linked to the partner account.')
    }
    let needsSave = false
    if (!member.firebaseUid) {
      member.firebaseUid = identity.uid
      needsSave = true
    }
    if (!member.status) {
      member.status = 'approved'
      needsSave = true
    }
    if (needsSave) {
      try {
        await member.save()
      } catch (caught) {
        if (typeof caught === 'object' && caught !== null && 'code' in caught && caught.code === 11000) {
          throw new HttpError(409, 'This Google account is already linked to a partner account.')
        }
        throw caught
      }
    }
  }

  await TeamSessionModel.deleteMany({ member: member._id })
  await createTeamSession(response, member._id)
  const profileReminderEmailSent = await ensureIncompleteProfileReminder(member._id, request.id)
  const profileMember = await loadTeamProfileMember(member._id)
  if (!profileMember) throw new HttpError(404, 'Partner account not found')
  response.json({
    member: teamMemberResponse(profileMember as TeamProfileMember, profileReminderEmailSent),
  })
}

export async function getTeamSession(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const profileReminderEmailSent = await ensureIncompleteProfileReminder(member._id, request.id)
  const profileMember = await loadTeamProfileMember(member._id)
  if (!profileMember) throw new HttpError(404, 'Partner account not found')
  response.json({ member: teamMemberResponse(profileMember as TeamProfileMember, profileReminderEmailSent) })
}

export async function saveTeamProfile(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const profile = await loadTeamProfileMember(member._id)
  if (!profile) throw new HttpError(404, 'Partner account not found')
  const input = teamPartnerProfileSchema.parse(request.body)
  const files = uploadedProfileFiles(request)
  const profilePhoto = files.profilePhoto
  const aadhaarPdf = files.aadhaarPdf
  const aadhaarFront = files.aadhaarFront
  const aadhaarBack = files.aadhaarBack
  if (!input.aadhaarNumber && !profile.aadhaarNumberEncrypted) {
    throw new HttpError(400, 'Enter your Aadhaar number to complete your profile.')
  }
  if (profilePhoto && !allowedTeamImageTypes.has(profilePhoto.mimetype)) {
    throw new HttpError(400, 'Upload a JPEG, PNG, WebP or HEIC image for your profile photo.')
  }
  if (aadhaarPdf && aadhaarPdf.mimetype !== 'application/pdf') {
    throw new HttpError(400, 'Upload a PDF containing both Aadhaar sides, or upload the front and back images separately.')
  }
  if ((aadhaarFront && !allowedTeamImageTypes.has(aadhaarFront.mimetype))
    || (aadhaarBack && !allowedTeamImageTypes.has(aadhaarBack.mimetype))) {
    throw new HttpError(400, 'Upload JPEG, PNG, WebP or HEIC images for the Aadhaar front and back.')
  }
  if (aadhaarPdf && (aadhaarFront || aadhaarBack)) {
    throw new HttpError(400, 'Upload either one Aadhaar PDF or both sides as images, not both formats at once.')
  }
  if ((aadhaarFront || aadhaarBack) && profile.aadhaarPdf && !(aadhaarFront && aadhaarBack)) {
    throw new HttpError(400, 'To switch from an Aadhaar PDF to images, upload both the front and back.')
  }
  const uploadedIds: Types.ObjectId[] = []
  const replacedFiles: TeamProfileFile[] = []
  const nextProfile: TeamProfileMember = {
    _id: profile._id,
    name: input.name,
    email: profile.email,
    phone: `+91${input.phone}`,
    state: input.state,
    district: input.district,
    aadhaarNumberEncrypted: input.aadhaarNumber
      ? encryptTeamAadhaarNumber(input.aadhaarNumber, profileEncryptionKey(), String(member._id))
      : profile.aadhaarNumberEncrypted,
    status: profile.status,
    profilePhoto: profilePhoto ? undefined : profile.profilePhoto,
    aadhaarPdf: profile.aadhaarPdf,
    aadhaarFront: profile.aadhaarFront,
    aadhaarBack: profile.aadhaarBack,
  }
  const setFields: Record<string, unknown> = {
    name: nextProfile.name,
    phone: nextProfile.phone,
    state: nextProfile.state,
    district: nextProfile.district,
    ...(input.aadhaarNumber ? { aadhaarNumberEncrypted: nextProfile.aadhaarNumberEncrypted } : {}),
  }
  const unsetFields: Record<string, ''> = { capital: '' }
  try {
    if (profilePhoto) {
      const saved = await uploadEncryptedTeamProfileFile(member._id, profilePhoto, 'profile_photo', 'partner-profile-photo')
      uploadedIds.push(saved.fileId)
      if (profile.profilePhoto) replacedFiles.push(profile.profilePhoto)
      nextProfile.profilePhoto = saved
      setFields.profilePhoto = saved
    }
    if (aadhaarPdf) {
      for (const previous of [profile.aadhaarPdf, profile.aadhaarFront, profile.aadhaarBack]) {
        if (previous) replacedFiles.push(previous)
      }
      const saved = await uploadEncryptedTeamProfileFile(member._id, aadhaarPdf, 'aadhaar_pdf', 'partner-aadhaar.pdf')
      uploadedIds.push(saved.fileId)
      nextProfile.aadhaarPdf = saved
      nextProfile.aadhaarFront = null
      nextProfile.aadhaarBack = null
      setFields.aadhaarPdf = saved
      unsetFields.aadhaarFront = ''
      unsetFields.aadhaarBack = ''
    } else if (aadhaarFront || aadhaarBack) {
      if (profile.aadhaarPdf) replacedFiles.push(profile.aadhaarPdf)
      if (aadhaarFront && profile.aadhaarFront) replacedFiles.push(profile.aadhaarFront)
      if (aadhaarBack && profile.aadhaarBack) replacedFiles.push(profile.aadhaarBack)
      nextProfile.aadhaarPdf = null
      unsetFields.aadhaarPdf = ''
      if (aadhaarFront) {
        const saved = await uploadEncryptedTeamProfileFile(member._id, aadhaarFront, 'aadhaar_front', 'partner-aadhaar-front')
        uploadedIds.push(saved.fileId)
        nextProfile.aadhaarFront = saved
        setFields.aadhaarFront = saved
      }
      if (aadhaarBack) {
        const saved = await uploadEncryptedTeamProfileFile(member._id, aadhaarBack, 'aadhaar_back', 'partner-aadhaar-back')
        uploadedIds.push(saved.fileId)
        nextProfile.aadhaarBack = saved
        setFields.aadhaarBack = saved
      }
    }
    const updated = await TeamMemberModel.updateOne(
      { _id: member._id },
      { $set: setFields, ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}) },
    )
    if (!updated.matchedCount) throw new HttpError(404, 'Partner account not found')
  } catch (error) {
    for (const fileId of uploadedIds) await bucket().delete(fileId)
    throw error
  }

  for (const previous of replacedFiles) await bucket().delete(previous.fileId)
  if (isTeamPartnerProfileComplete(nextProfile)) {
    await TeamPartnerNotificationModel.updateOne(
      { teamMember: member._id, kind: 'profile_reminder' },
      { $set: { readAt: new Date() } },
    )
  }
  response.json({
    member: teamMemberResponse(nextProfile),
    message: isTeamPartnerProfileComplete(nextProfile)
      ? 'Your partner profile was saved securely.'
      : 'Your partner profile was saved securely. Add the missing personal details, photo, Aadhaar number, or Aadhaar document to complete it.',
  })
}

export async function downloadTeamProfileFile(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const profile = await loadTeamProfileMember(member._id)
  if (!profile) throw new HttpError(404, 'Partner account not found')
  const files: Record<string, TeamProfileFile | null | undefined> = {
    photo: profile.profilePhoto,
    'aadhaar-pdf': profile.aadhaarPdf,
    'aadhaar-front': profile.aadhaarFront,
    'aadhaar-back': profile.aadhaarBack,
  }
  const kindParam = request.params.kind
  const kind = Array.isArray(kindParam) ? kindParam[0] : kindParam
  const file = files[kind]
  if (!file) throw new HttpError(404, 'Profile file not found')
  const chunks: Buffer[] = []
  for await (const chunk of bucket().openDownloadStream(file.fileId)) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const content = decryptTeamProfileFile(Buffer.concat(chunks), profileEncryptionKey(), String(member._id))
  const filename = file.filename.replace(/[^\x20-\x7e]|["\\]/g, '_')
  response.setHeader('Content-Type', file.contentType)
  response.setHeader('Content-Disposition', `${kind === 'photo' ? 'inline' : 'attachment'}; filename="${filename}"`)
  response.setHeader('Content-Length', content.length)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Cache-Control', 'private, no-store')
  response.end(content)
}

export async function logoutTeam(request: Request, response: Response): Promise<void> {
  await destroyTeamSession(request, response)
  response.status(204).end()
}

export async function listTeamLeads(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  const withdrawnLeads = await TeamLeadTrackingModel.find({ teamMember: member._id, withdrawnAt: { $ne: null } })
    .select('lead')
    .lean()
  const items = await LeadModel.find({
    teamMember: member._id,
    _id: { $nin: withdrawnLeads.map((record) => record.lead) },
  })
    .select('leadId name phone email service source stage status createdAt loanAmount loanDetails notes city')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()
  const [documents, trackingRecords, commissionRecords] = await Promise.all([
    LeadDocumentModel.find({ lead: { $in: items.map(({ _id }) => _id) } })
      .select('lead name notes file.filename file.contentType file.size')
      .sort({ createdAt: -1 })
      .lean(),
    TeamLeadTrackingModel.find({ teamMember: member._id, lead: { $in: items.map(({ _id }) => _id) } }).lean(),
    TeamCommissionModel.find({ teamMember: member._id, lead: { $in: items.map(({ _id }) => _id) } }).select('lead').lean(),
  ])
  const documentsByLead = new Map<string, Array<{
    id: string
    name: string
    key?: string
    filename?: string
    contentType?: string
    size?: number
  }>>()
  for (const document of documents) {
    const leadId = String(document.lead)
    const leadDocuments = documentsByLead.get(leadId) ?? []
    leadDocuments.push({
      id: String(document._id),
      name: document.name,
      key: document.notes?.startsWith('team-document:') ? document.notes.slice('team-document:'.length) : undefined,
      filename: document.file?.filename,
      contentType: document.file?.contentType,
      size: document.file?.size,
    })
    documentsByLead.set(leadId, leadDocuments)
  }
  const trackingByLead = new Map(trackingRecords.map((record) => [String(record.lead), record]))
  const commissionLeadIds = new Set(commissionRecords.map((commission) => String(commission.lead)))
  response.json({
    items: items.map((item) => ({
      ...item,
      documents: documentsByLead.get(String(item._id)) ?? [],
      documentCount: documentsByLead.get(String(item._id))?.filter((document) => Boolean(document.filename)).length ?? 0,
      tracking: trackingResponse(
        trackingByLead.get(String(item._id)),
        defaultTrackingStatus(item.status, commissionLeadIds.has(String(item._id))),
      ),
    })),
  })
}

export async function downloadTeamLeadDocument(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  if (!mongoose.isValidObjectId(request.params.id) || !mongoose.isValidObjectId(request.params.documentId)) {
    throw new HttpError(400, 'Invalid lead or document id')
  }

  const lead = await LeadModel.findOne({
    _id: request.params.id,
    teamMember: member._id,
    archived: { $ne: true },
  }).select('_id').lean()
  if (!lead) throw new HttpError(404, 'Lead not found')

  const document = await LeadDocumentModel.findOne({
    _id: request.params.documentId,
    lead: lead._id,
  }).select('file').lean()
  if (!document?.file) throw new HttpError(404, 'Document file not found')

  const { filename, contentType, fileId } = document.file
  const asciiName = filename.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const disposition = allowedTeamDocumentTypes.has(contentType) ? 'inline' : 'attachment'
  response.setHeader('Content-Type', contentType)
  response.setHeader('Content-Disposition', `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`)
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Cache-Control', 'private, no-store')
  const storage = bucket()
  const storedFile = await storage.find({ _id: fileId }).next()
  if (!storedFile) throw new HttpError(404, 'Document file not found')
  if (storedFile.metadata?.encrypted !== true) {
    storage.openDownloadStream(fileId).on('error', () => response.destroy()).pipe(response)
    return
  }
  const chunks: Buffer[] = []
  for await (const chunk of storage.openDownloadStream(fileId)) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const content = decryptTeamProfileFile(Buffer.concat(chunks), profileEncryptionKey(), String(member._id), 'lead-documents')
  response.setHeader('Content-Length', content.length)
  response.end(content)
}

export async function listTeamPartnerNotifications(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  const query = pageQuerySchema.parse(request.query)
  const filter = { teamMember: member._id }
  const [notifications, total, unreadCount] = await Promise.all([
    TeamPartnerNotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    TeamPartnerNotificationModel.countDocuments(filter),
    TeamPartnerNotificationModel.countDocuments({ ...filter, readAt: null }),
  ])
  const leads = await LeadModel.find({
    _id: { $in: notifications.map((item) => item.lead) },
    teamMember: member._id,
  })
    .select('leadId name')
    .lean()
  const leadsById = new Map(leads.map((lead) => [String(lead._id), lead]))
  response.json({
    ...paged(notifications.map((notification) => ({
      id: String(notification._id),
      kind: notification.kind ?? 'lead_update',
      lead: leadsById.get(String(notification.lead)) ?? null,
      status: notification.status ?? null,
      title: notification.title,
      message: notification.message,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    })), total, query.page, query.limit),
    unreadCount,
  })
}

export async function markTeamPartnerNotificationRead(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid notification id')
  const notification = await TeamPartnerNotificationModel.findOneAndUpdate(
    { _id: request.params.id, teamMember: member._id },
    { $set: { readAt: new Date() } },
    { new: true },
  ).select('_id').lean()
  if (!notification) throw new HttpError(404, 'Notification not found')
  response.status(204).end()
}

export async function getTeamEarnings(_request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  const [commissions, payoutMember] = await Promise.all([
    TeamCommissionModel.find({ teamMember: member._id }).sort({ createdAt: -1 }).lean(),
    TeamMemberModel.findById(member._id).select('+payoutDetailsEncrypted payoutDetailsUpdatedAt').lean(),
  ])
  const leads = await LeadModel.find({
    _id: { $in: commissions.map((commission) => commission.lead) },
    teamMember: member._id,
  })
    .select('leadId name service')
    .lean()
  const leadsById = new Map(leads.map((lead) => [String(lead._id), lead]))
  const summary = summarizeTeamCommissions(commissions)

  response.json({
    summary,
    payoutDetails: {
      saved: Boolean(payoutMember?.payoutDetailsEncrypted),
      updatedAt: payoutMember?.payoutDetailsUpdatedAt ?? null,
    },
    commissions: commissions.map((commission) => ({
      id: String(commission._id),
      lead: leadsById.get(String(commission.lead)) ?? null,
      disbursedAmount: commission.disbursedAmount,
      commissionRate: commission.commissionRate,
      commissionAmount: commission.commissionAmount,
      status: commission.status,
      verifiedAt: commission.verifiedAt,
      approvedAt: commission.approvedAt,
      rejectedAt: commission.rejectedAt,
      rejectionReason: commission.rejectionReason,
      paidAt: commission.paidAt,
      paymentReference: commission.status === 'paid' ? commission.paymentReference : null,
    })),
  })
}

export async function saveTeamPayoutDetails(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  const input = teamPayoutDetailsSchema.parse(request.body)

  const key = payoutEncryptionKey()
  const payoutMember = await TeamMemberModel.findById(member._id).select('+payoutDetailsEncrypted')
  if (!payoutMember) throw new HttpError(404, 'Partner account not found')
  payoutMember.payoutDetailsEncrypted = encryptTeamPartnerValue(
    input,
    key,
    String(member._id),
    'payout-details',
  )
  payoutMember.payoutDetailsUpdatedAt = new Date()
  await payoutMember.save()
  await TeamCommissionModel.updateMany(
    { teamMember: member._id, status: 'awaiting_bank_details' },
    { $set: { status: 'ready_for_payout' } },
  )
  await logActivity({
    origin: 'website',
    action: 'team_payout_details_saved',
    entityType: 'team_member',
    entityId: member._id,
    notes: 'Partner submitted or updated encrypted payout details',
  })
  await sendTeamEmail({
    to: member.email,
    name: member.name,
    subject: 'Your Dhanvia payment details have been saved',
    text: 'Your payout details have been saved securely. Any commission still under review will remain pending until an admin decision; approved commissions will be prepared for manual payout. We will email you when a commission is approved or paid.',
    failureMessage: 'Payment details were saved securely, but the confirmation email failed. Do not re-enter your bank details; contact support if needed.',
    requestId: request.id,
  })
  response.json({ message: 'Payment details saved securely.' })
}

export async function createTeamLead(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  const profile = await loadTeamProfileMember(member._id)
  if (!profile || !isTeamPartnerProfileComplete(profile)) {
    throw new HttpError(409, 'Complete your partner profile details, Aadhaar number, photo, and Aadhaar document before submitting a lead.')
  }
  const input = teamLeadSchema.parse(request.body)
  const files = (request.files ?? []) as Express.Multer.File[]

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
    loanDetails: input.loanDetails,
  }, { id: null, origin: 'website' }, { allowDuplicate: true })

  await saveTeamDocuments(request, lead, member, files)
  await recordTeamLeadTrackingUpdate({
    teamMemberId: member._id,
    leadId: lead._id,
    leadReference: lead.leadId,
    status: 'verification_pending',
    remark: 'Your lead was submitted and is waiting for verification and eligibility checking.',
    partnerName: member.name,
    partnerEmail: member.email,
    requestId: request.id,
    notifyByEmail: false,
  })

  response.status(201).json({
    lead: { id: lead._id, leadId: lead.leadId, name: lead.name, service: lead.service },
    message: 'Lead sent to Dhanvia. You can follow its progress below.',
  })
}

export async function updateTeamLead(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid lead id')

  const lead = await LeadModel.findOne({ _id: request.params.id, teamMember: member._id })
  if (!lead) throw new HttpError(404, 'Lead not found')
  if (lead.archived) throw new HttpError(409, 'This referral has been withdrawn and can no longer be edited.')
  const input = updateTeamLeadSchema.parse(request.body)
  const files = (request.files ?? []) as Express.Multer.File[]

  const previousValue = {
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    service: lead.service,
    loanAmount: lead.loanAmount,
    loanDetails: lead.loanDetails,
    city: lead.city,
    notes: lead.notes,
  }

  if (input.name !== undefined) lead.name = input.name
  if (input.phone !== undefined) lead.phone = `+91${input.phone}`
  if (input.email !== undefined) lead.email = input.email || undefined
  if (input.loanType !== undefined) lead.service = input.loanType
  if (input.loanAmount !== undefined) lead.loanAmount = input.loanAmount ?? undefined
  if (input.city !== undefined) lead.city = input.city
  if (input.notes !== undefined) lead.notes = input.notes
  if (input.loanDetails !== undefined) lead.loanDetails = input.loanDetails
  await lead.save()
  await logActivity({
    lead: lead._id,
    customer: lead.customer,
    origin: 'website',
    action: 'team_lead_updated',
    previousValue,
    newValue: {
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      service: lead.service,
      loanAmount: lead.loanAmount,
      loanDetails: lead.loanDetails,
      city: lead.city,
      notes: lead.notes,
    },
    notes: `Updated by partner ${member.name}`,
  })
  await saveTeamDocuments(request, lead, member, files)

  response.json({
    lead: {
      _id: lead._id,
      leadId: lead.leadId,
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      service: lead.service,
      loanAmount: lead.loanAmount,
      loanDetails: lead.loanDetails,
      city: lead.city,
      notes: lead.notes,
    },
    message: 'Lead details updated.',
  })
}

export async function withdrawTeamLead(request: Request, response: Response): Promise<void> {
  const member = getMember(response)
  if (member.status !== 'approved') throw new HttpError(403, 'Your partner account is waiting for admin approval.')
  if (!mongoose.isValidObjectId(request.params.id)) throw new HttpError(400, 'Invalid lead id')

  const lead = await LeadModel.findOne({ _id: request.params.id, teamMember: member._id })
    .select('leadId customer stage status archived')
    .lean()
  if (!lead) throw new HttpError(404, 'Lead not found')
  const [tracking, commission] = await Promise.all([
    TeamLeadTrackingModel.findOne({ teamMember: member._id, lead: lead._id }).lean(),
    TeamCommissionModel.exists({ teamMember: member._id, lead: lead._id }),
  ])
  if (!canWithdrawTeamLead({
    leadStage: lead.stage,
    leadStatus: lead.status,
    archived: lead.archived,
    hasCommission: Boolean(commission),
    trackingStatus: tracking?.status,
    trackingUpdateCount: tracking?.updates.length ?? 0,
    withdrawnAt: tracking?.withdrawnAt,
  })) {
    throw new HttpError(409, 'Only newly submitted referrals that have not entered verification can be withdrawn.')
  }

  const withdrawnAt = new Date()
  let createdTrackingId: typeof lead._id | undefined
  if (tracking) {
    const updated = await TeamLeadTrackingModel.updateOne(
      {
        _id: tracking._id,
        status: 'verification_pending',
        withdrawnAt: null,
        updates: { $size: tracking.updates.length },
      },
      { $set: { withdrawnAt, withdrawalReason: 'Withdrawn by partner' } },
    )
    if (updated.modifiedCount !== 1) {
      throw new HttpError(409, 'This referral changed while you were withdrawing it. Refresh and try again.')
    }
  } else {
    const created = await TeamLeadTrackingModel.create({
      lead: lead._id,
      teamMember: member._id,
      status: 'verification_pending',
      withdrawnAt,
      withdrawalReason: 'Withdrawn by partner',
    })
    createdTrackingId = created._id
  }

  const archivedLead = await LeadModel.findOneAndUpdate(
    {
      _id: lead._id,
      teamMember: member._id,
      stage: 'new',
      status: 'new',
      archived: { $ne: true },
    },
    { $set: { archived: true } },
    { new: true },
  ).select('_id').lean()
  if (!archivedLead) {
    if (tracking) {
      await TeamLeadTrackingModel.updateOne(
        { _id: tracking._id, withdrawnAt },
        { $set: { withdrawnAt: null, withdrawalReason: '' } },
      )
    } else if (createdTrackingId) {
      await TeamLeadTrackingModel.deleteOne({ _id: createdTrackingId, withdrawnAt })
    }
    throw new HttpError(409, 'This referral changed while you were withdrawing it. Refresh and try again.')
  }

  await logActivity({
    lead: lead._id,
    customer: lead.customer,
    origin: 'website',
    action: 'team_lead_withdrawn',
    previousValue: 'active referral',
    newValue: 'archived',
    notes: `Withdrawn by partner ${member.name}; original CRM history retained.`,
  })
  response.json({ message: 'Referral withdrawn. Its CRM and audit history have been preserved.' })
}
