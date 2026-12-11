interface TrainingGuide {
  title: string
  description: string
  body: string
  steps: string[]
}

function toPdfText(value: string): string {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/[\\()]/g, '\\$&')
}

function wrapLine(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (word.length > width) {
      if (line) lines.push(line)
      line = ''
      for (let offset = 0; offset < word.length; offset += width) {
        const part = word.slice(offset, offset + width)
        if (part.length === width) lines.push(part)
        else line = part
      }
    } else if (!line) {
      line = word
    } else if (`${line} ${word}`.length <= width) {
      line += ` ${word}`
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

function guideLines(guide: TrainingGuide): string[] {
  const lines = [
    guide.title,
    '',
    guide.description,
    '',
    ...guide.body.split(/\r?\n/),
    '',
    'Steps',
    ...guide.steps.map((step, index) => `${index + 1}. ${step}`),
  ]
  return lines.flatMap((line) => wrapLine(toPdfText(line), 88))
}

function pageContent(lines: string[]): string {
  const commands = ['BT', '/F1 17 Tf', '50 754 Td']
  lines.forEach((line, index) => {
    if (index === 1) commands.push('/F1 10 Tf')
    if (index > 0) commands.push('0 -14 Td')
    commands.push(`(${line}) Tj`)
  })
  commands.push('ET')
  return commands.join('\n')
}

export function createTrainingGuidePdf(guide: TrainingGuide): Buffer {
  const allLines = guideLines(guide)
  const pageSize = 48
  const pages = Array.from({ length: Math.ceil(allLines.length / pageSize) }, (_, index) =>
    allLines.slice(index * pageSize, (index + 1) * pageSize),
  )
  const fontObjectId = 3 + pages.length * 2
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ]

  pages.forEach((lines, index) => {
    const pageObjectId = 3 + index * 2
    const contentObjectId = pageObjectId + 1
    const content = pageContent(lines)
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
    )
  })
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')

  const parts = ['%PDF-1.4\n']
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(parts.join(''), 'ascii'))
    parts.push(`${index + 1} 0 obj\n${object}\nendobj\n`)
  })
  const xrefOffset = Buffer.byteLength(parts.join(''), 'ascii')
  parts.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`)
  parts.push(offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join(''))
  parts.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`)
  return Buffer.from(parts.join(''), 'ascii')
}
