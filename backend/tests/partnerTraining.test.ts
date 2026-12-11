import assert from 'node:assert/strict'
import test from 'node:test'
import { getYouTubeVideoId } from '../src/domain/partnerTraining.ts'
import { partnerTrainingInputSchema } from '../src/validation/partnerTraining.ts'

test('extracts video IDs from supported YouTube URL formats', () => {
  assert.equal(getYouTubeVideoId('https://www.youtube.com/watch?v=Rf1AuLpZxzk'), 'Rf1AuLpZxzk')
  assert.equal(getYouTubeVideoId('https://www.youtube.com/embed/Rf1AuLpZxzk?si=example'), 'Rf1AuLpZxzk')
  assert.equal(getYouTubeVideoId('https://youtu.be/Rf1AuLpZxzk'), 'Rf1AuLpZxzk')
})

test('rejects insecure, unrelated, and malformed video URLs', () => {
  assert.equal(getYouTubeVideoId('http://www.youtube.com/embed/Rf1AuLpZxzk'), null)
  assert.equal(getYouTubeVideoId('https://example.com/embed/Rf1AuLpZxzk'), null)
  assert.equal(getYouTubeVideoId('https://www.youtube.com/embed/short'), null)
})

test('validates serialized guide steps and prevents empty guides', () => {
  const valid = partnerTrainingInputSchema.safeParse({
    title: 'Lead submission',
    kind: 'guide',
    steps: JSON.stringify(['Open the lead form', 'Submit customer details']),
    published: 'true',
  })
  assert.equal(valid.success, true)
  if (valid.success) assert.deepEqual(valid.data.steps, ['Open the lead form', 'Submit customer details'])

  assert.equal(partnerTrainingInputSchema.safeParse({
    title: 'Empty guide',
    kind: 'guide',
    steps: '[]',
  }).success, false)
})

test('only accepts YouTube video URLs for video materials', () => {
  const result = partnerTrainingInputSchema.safeParse({
    title: 'Partner walkthrough',
    kind: 'video',
    videoUrl: 'https://example.com/watch?v=Rf1AuLpZxzk',
  })
  assert.equal(result.success, false)
})
