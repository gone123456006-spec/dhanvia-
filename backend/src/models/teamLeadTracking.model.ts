import { Schema, model } from 'mongoose'
import { teamLeadTrackingStatuses } from '../domain/teamLeadTracking.js'

const trackingUpdateSchema = new Schema(
  {
    fromStatus: { type: String, enum: teamLeadTrackingStatuses, default: null },
    status: { type: String, enum: teamLeadTrackingStatuses, required: true },
    remark: { type: String, trim: true, maxlength: 1000, default: '' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
)

const teamLeadTrackingSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true, unique: true, index: true },
    teamMember: { type: Schema.Types.ObjectId, ref: 'TeamMember', required: true, index: true },
    status: { type: String, enum: teamLeadTrackingStatuses, required: true, default: 'verification_pending' },
    updates: { type: [trackingUpdateSchema], default: [] },
    withdrawnAt: { type: Date, default: null },
    withdrawalReason: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
)

teamLeadTrackingSchema.index({ teamMember: 1, updatedAt: -1 })

export const TeamLeadTrackingModel = model('TeamLeadTracking', teamLeadTrackingSchema)
