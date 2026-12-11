import { Schema, model } from 'mongoose'

const teamSessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    member: { type: Schema.Types.ObjectId, ref: 'TeamMember', required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
)
teamSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const TeamSessionModel = model('TeamSession', teamSessionSchema)
