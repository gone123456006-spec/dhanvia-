import assert from 'node:assert/strict'
import test from 'node:test'
import { createTrainingGuidePdf } from '../src/domain/partnerTrainingPdf.ts'

test('creates a PDF version of the training guide and wraps long content across pages', () => {
  const pdf = createTrainingGuidePdf({
    title: 'How to find and submit a lead',
    description: 'Partner training',
    body: 'Use Submit a lead in the partner portal.',
    steps: Array.from({ length: 60 }, (_, index) => `Step ${index + 1}: complete the customer referral form.`),
  })
  const text = pdf.toString('ascii')
  assert.equal(text.startsWith('%PDF-1.4'), true)
  assert.match(text, /How to find and submit a lead/)
  assert.match(text, /\/Count 2/)
  assert.match(text, /%%EOF$/)

  const startXref = Number(text.match(/startxref\n(\d+)/)?.[1])
  assert.equal(text.slice(startXref, startXref + 5), 'xref\n')
  const objectOffsets = text.slice(startXref).split('\n').slice(3, 3 + 9).map((line) => Number(line.slice(0, 10)))
  objectOffsets.forEach((offset, index) => {
    if (offset > 0) assert.equal(text.slice(offset).startsWith(`${index + 1} 0 obj`), true)
  })
})
