import { createHash, randomBytes } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import type { Types } from 'mongoose'
import { env } from '../config/env.js'
import { TeamMemberModel } from '../models/teamMember.model.js'
import { TeamSessionModel } from '../models/teamAccess.model.js'
import { HttpError } from './errorHandler.js'

export const TEAM_SESSION_COOKIE = 'dhanvia_team_session'

export interface TeamMember {
  _id: Types.ObjectId
  name: string
  email: string
  phone: string
  status: 'pending' | 'approved' | 'rejected'
}

declare module 'express-serve-static-core' {
  interface ResponseLocals {
    teamMember?: TeamMember
  }
}

export function hashTeamToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createTeamSession(response: Response, memberId: Types.ObjectId): Promise<void> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + env.sessionTtlDays * 86_400_000)
  await TeamSessionModel.create({ tokenHash: hashTeamToken(token), member: memberId, expiresAt })
  response.cookie(TEAM_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'strict',
    expires: expiresAt,
    path: '/api/team',
  })
}

export async function requireTeamSession(request: Request, response: Response, next: NextFunction): Promise<void> {
  const token = request.cookies?.[TEAM_SESSION_COOKIE]
  if (!token) throw new HttpError(401, 'Please sign in to continue')

  const session = await TeamSessionModel.findOne({
    tokenHash: hashTeamToken(token),
    expiresAt: { $gt: new Date() },
  }).lean()
  if (!session) throw new HttpError(401, 'Your session has expired. Please sign in again')

  const member = await TeamMemberModel.findById(session.member).select('name email phone status').lean()
  if (!member) throw new HttpError(401, 'Team account not found')
  response.locals.teamMember = {
    _id: member._id,
    name: member.name,
    email: member.email,
    phone: member.phone,
    status: member.status ?? 'approved',
  }
  next()
}

export function currentTeamMember(response: Response): TeamMember {
  const member = response.locals.teamMember
  if (!member) throw new HttpError(401, 'Please sign in to continue')
  return member
}

export async function destroyTeamSession(request: Request, response: Response): Promise<void> {
  const token = request.cookies?.[TEAM_SESSION_COOKIE]
  if (token) await TeamSessionModel.deleteOne({ tokenHash: hashTeamToken(token) })
  response.clearCookie(TEAM_SESSION_COOKIE, { path: '/api/team' })
}

export function requireTeamCsrf(request: Request, _response: Response, next: NextFunction): void {
  if (request.get('x-requested-with') !== 'dhanvia-team') {
    throw new HttpError(403, 'Missing request verification header')
  }
  next()
}
