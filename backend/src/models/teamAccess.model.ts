import { Schema, model } from 'mongoose'

const teamOtpSchema = new Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    mode: { type: String, enum: ['signup', 'login'], required: true },
    name: { type: String, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 16 },
    codeHash: { type: String, required: true },
    salt: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
)
teamOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const teamSessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    member: { type: Schema.Types.ObjectId, ref: 'TeamMember', required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
)
teamSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const TeamOtpModel = model('TeamOtp', teamOtpSchema)
export const TeamSessionModel = model('TeamSession', teamSessionSchema)
