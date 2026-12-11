import { Schema, model } from 'mongoose'

const profileFileSchema = new Schema(
  {
    fileId: { type: Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true, maxlength: 80 },
    contentType: { type: String, required: true, maxlength: 80 },
    size: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const teamMemberSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, unique: true },
    firebaseUid: { type: String, trim: true, maxlength: 128, unique: true, sparse: true, select: false },
    phone: { type: String, required: true, trim: true, maxlength: 16 },
    state: { type: String, trim: true, maxlength: 80, default: '' },
    district: { type: String, trim: true, maxlength: 100, default: '' },
    aadhaarNumberEncrypted: { type: String, select: false, default: null },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    profilePhoto: { type: profileFileSchema, default: null, select: false },
    aadhaarPdf: { type: profileFileSchema, default: null, select: false },
    aadhaarFront: { type: profileFileSchema, default: null, select: false },
    aadhaarBack: { type: profileFileSchema, default: null, select: false },
    profileReminderClaimedAt: { type: Date, default: null, select: false },
    profileReminderEmailAttemptedAt: { type: Date, default: null, select: false },
    profileReminderSentAt: { type: Date, default: null, select: false },
    payoutDetailsEncrypted: { type: String, select: false, default: null },
    payoutDetailsUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true },
)

export const TeamMemberModel = model('TeamMember', teamMemberSchema)
