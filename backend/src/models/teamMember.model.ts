import { Schema, model } from 'mongoose'

const teamMemberSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, unique: true },
    phone: { type: String, required: true, trim: true, maxlength: 16 },
  },
  { timestamps: true },
)

export const TeamMemberModel = model('TeamMember', teamMemberSchema)
