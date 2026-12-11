import { Schema, model } from 'mongoose'
import { teamLeadTrackingStatuses } from '../domain/teamLeadTracking.js'

const teamPartnerNotificationSchema = new Schema(
  {
    teamMember: { type: Schema.Types.ObjectId, ref: 'TeamMember', required: true, index: true },
    kind: { type: String, enum: ['lead_update', 'profile_reminder'], default: 'lead_update', required: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    status: { type: String, enum: teamLeadTrackingStatuses, default: null },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 1200 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
)

teamPartnerNotificationSchema.index({ teamMember: 1, createdAt: -1 })
teamPartnerNotificationSchema.index({ teamMember: 1, readAt: 1 })
teamPartnerNotificationSchema.index(
  { teamMember: 1, kind: 1 },
  { unique: true, partialFilterExpression: { kind: 'profile_reminder' } },
)

export const TeamPartnerNotificationModel = model('TeamPartnerNotification', teamPartnerNotificationSchema)
