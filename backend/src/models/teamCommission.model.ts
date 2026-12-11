import { Schema, model } from 'mongoose'

const teamCommissionSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true, unique: true, index: true },
    teamMember: { type: Schema.Types.ObjectId, ref: 'TeamMember', required: true, index: true },
    disbursedAmount: { type: Number, required: true, min: 0, max: 1_000_000_000 },
    commissionRate: { type: Number, required: true, default: 3, min: 0, max: 100 },
    commissionAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending_approval', 'awaiting_bank_details', 'ready_for_payout', 'rejected', 'paid'],
      required: true,
      default: 'pending_approval',
      index: true,
    },
    verifiedAt: { type: Date, required: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    paidAt: { type: Date, default: null },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    paymentReference: { type: String, trim: true, maxlength: 120, default: null },
  },
  { timestamps: true },
)

teamCommissionSchema.index({ teamMember: 1, createdAt: -1 })

export const TeamCommissionModel = model('TeamCommission', teamCommissionSchema)
