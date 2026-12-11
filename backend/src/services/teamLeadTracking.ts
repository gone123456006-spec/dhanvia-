import type { Types } from 'mongoose'
import type { TeamLeadTrackingStatus } from '../domain/teamLeadTracking.js'
import { teamLeadTrackingLabels } from '../domain/teamLeadTracking.js'
import { TeamLeadTrackingModel } from '../models/teamLeadTracking.model.js'
import { TeamPartnerNotificationModel } from '../models/teamPartnerNotification.model.js'
import { sendTeamEmail } from './teamEmail.js'

export async function recordTeamLeadTrackingUpdate(input: {
  teamMemberId: Types.ObjectId
  leadId: Types.ObjectId
  leadReference: string
  status: TeamLeadTrackingStatus
  remark?: string
  updatedBy?: Types.ObjectId | null
  partnerName: string
  partnerEmail: string
  requestId?: string
  notifyByEmail?: boolean
  emailText?: string
  fallbackFromStatus?: TeamLeadTrackingStatus
}): Promise<void> {
  const existing = await TeamLeadTrackingModel.findOne({
    lead: input.leadId,
    teamMember: input.teamMemberId,
  }).select('status').lean()
  const fromStatus = existing?.status ?? input.fallbackFromStatus ?? null
  const remark = input.remark?.trim() ?? ''
  const title = `${input.leadReference}: ${teamLeadTrackingLabels[input.status]}`
  const message = remark
    ? `${teamLeadTrackingLabels[input.status]}. ${remark}`
    : `Your referral ${input.leadReference} is now at: ${teamLeadTrackingLabels[input.status]}.`
  const createdAt = new Date()

  await TeamLeadTrackingModel.findOneAndUpdate(
    { lead: input.leadId, teamMember: input.teamMemberId },
    {
      $set: { status: input.status },
      $push: {
        updates: {
          fromStatus,
          status: input.status,
          remark,
          updatedBy: input.updatedBy ?? null,
          createdAt,
        },
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
  await TeamPartnerNotificationModel.create({
    teamMember: input.teamMemberId,
    lead: input.leadId,
    status: input.status,
    title,
    message,
    createdAt,
  })

  if (input.notifyByEmail === false) return
  await sendTeamEmail({
    to: input.partnerEmail,
    name: input.partnerName,
    subject: `Dhanvia referral update: ${teamLeadTrackingLabels[input.status]}`,
    text: input.emailText ?? `${title}. ${remark}`.trim(),
    failureMessage: 'The update is saved and visible in your partner dashboard, but the email notification failed.',
    requestId: input.requestId,
  })
}
