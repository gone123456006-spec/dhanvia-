import { z } from 'zod'
import { getYouTubeVideoId } from '../domain/partnerTraining.js'

function parseSteps(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

function parseBoolean(value: unknown): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  return value
}

export const partnerTrainingInputSchema = z.object({
  title: z.string().trim().min(2, 'Enter a title').max(120),
  description: z.string().trim().max(800).default(''),
  kind: z.enum(['video', 'pdf', 'guide']),
  videoUrl: z.preprocess(
    (value) => value === '' || value === null ? undefined : value,
    z.string().trim().url('Enter a valid YouTube URL').optional(),
  ),
  body: z.string().trim().max(12_000).default(''),
  steps: z.preprocess(parseSteps, z.array(z.string().trim().min(1).max(500)).max(30).default([])),
  published: z.preprocess(parseBoolean, z.boolean().default(false)),
  sortOrder: z.preprocess(
    (value) => value === '' || value === null ? undefined : value,
    z.coerce.number().int().min(0).max(1000).default(0),
  ),
}).superRefine((input, context) => {
  if (input.kind === 'video' && !getYouTubeVideoId(input.videoUrl)) {
    context.addIssue({ code: 'custom', path: ['videoUrl'], message: 'Use a valid HTTPS YouTube video URL.' })
  }
  if (input.kind === 'guide' && !input.body && input.steps.length === 0) {
    context.addIssue({ code: 'custom', path: ['body'], message: 'Add guide text or at least one step.' })
  }
})

export const partnerTrainingArchiveSchema = z.object({ archived: z.boolean() })
