import { Schema, model, type Types } from 'mongoose'

export type PartnerTrainingKind = 'video' | 'pdf' | 'guide'

export interface PartnerTrainingFile {
  fileId: Types.ObjectId
  filename: string
  contentType: 'application/pdf'
  size: number
}

export interface PartnerTrainingRecord {
  title: string
  description: string
  kind: PartnerTrainingKind
  videoUrl: string | null
  body: string
  steps: string[]
  file: PartnerTrainingFile | null
  published: boolean
  archived: boolean
  sortOrder: number
  systemKey?: string
  createdBy: Types.ObjectId | null
  updatedBy: Types.ObjectId | null
  createdAt: Date
  updatedAt: Date
}

const fileSchema = new Schema<PartnerTrainingFile>(
  {
    fileId: { type: Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true, maxlength: 160 },
    contentType: { type: String, enum: ['application/pdf'], required: true },
    size: { type: Number, required: true, min: 1 },
  },
  { _id: false },
)

const partnerTrainingSchema = new Schema<PartnerTrainingRecord>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 800, default: '' },
    kind: { type: String, enum: ['video', 'pdf', 'guide'], required: true },
    videoUrl: { type: String, trim: true, default: null },
    body: { type: String, trim: true, maxlength: 12_000, default: '' },
    steps: { type: [String], default: [] },
    file: { type: fileSchema, default: null },
    published: { type: Boolean, default: false, index: true },
    archived: { type: Boolean, default: false, index: true },
    sortOrder: { type: Number, min: 0, max: 1000, default: 0 },
    systemKey: { type: String, unique: true, sparse: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
)

partnerTrainingSchema.index({ archived: 1, published: 1, sortOrder: 1, createdAt: 1 })

export const PartnerTrainingModel = model<PartnerTrainingRecord>('PartnerTraining', partnerTrainingSchema)
