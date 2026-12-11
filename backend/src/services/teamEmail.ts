import nodemailer from 'nodemailer'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errorHandler.js'
import { logger } from '../utils/logger.js'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export async function sendTeamEmail(input: {
  to: string
  name: string
  subject: string
  text: string
  failureMessage?: string
  requestId?: string
}): Promise<void> {
  if (!env.brevoSmtpLogin || !env.brevoSmtpKey || !env.brevoSenderEmail) {
    throw new HttpError(503, input.failureMessage ?? 'Email delivery is not configured. Please contact the system administrator.')
  }

  const transporter = nodemailer.createTransport({
    host: env.brevoSmtpHost,
    port: env.brevoSmtpPort,
    secure: env.brevoSmtpPort === 465,
    requireTLS: env.brevoSmtpPort === 587 || env.brevoSmtpPort === 2525,
    auth: { user: env.brevoSmtpLogin, pass: env.brevoSmtpKey },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  })

  try {
    const body = escapeHtml(input.text).replaceAll('\n', '<br>')
    await transporter.sendMail({
      from: { name: 'Dhanvia', address: env.brevoSenderEmail },
      to: { name: input.name, address: input.to },
      subject: input.subject,
      text: input.text,
      html: `<div style="font-family:Arial,sans-serif;color:#202124;line-height:1.6"><p>Hello ${escapeHtml(input.name)},</p><p>${body}</p><p>Regards,<br>Dhanvia</p></div>`,
    })
  } catch (error) {
    const errorCode = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
    const responseCode = error instanceof Error && 'responseCode' in error && typeof error.responseCode === 'number'
      ? error.responseCode
      : undefined
    logger.warn('Team email delivery failed', {
      requestId: input.requestId,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorCode,
      responseCode,
    })
    throw new HttpError(502, input.failureMessage ?? 'The email could not be sent. Please try again.')
  } finally {
    transporter.close()
  }
}
