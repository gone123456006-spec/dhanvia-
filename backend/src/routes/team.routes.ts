import { Router } from 'express'
import multer from 'multer'
import {
  createTeamLead,
  getTeamSession,
  listTeamLeads,
  logoutTeam,
  requestTeamOtp,
  verifyTeamOtp,
} from '../controllers/team.controller.js'
import { requireTeamCsrf, requireTeamSession } from '../middleware/teamAuth.js'
import { teamOtpLimiter, teamVerifyLimiter } from '../middleware/rateLimits.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 8 },
})

export const teamRouter = Router()

teamRouter.post('/otp', teamOtpLimiter, requireTeamCsrf, requestTeamOtp)
teamRouter.post('/verify', teamVerifyLimiter, requireTeamCsrf, verifyTeamOtp)
teamRouter.get('/session', requireTeamSession, getTeamSession)
teamRouter.post('/logout', requireTeamSession, requireTeamCsrf, logoutTeam)
teamRouter.get('/leads', requireTeamSession, listTeamLeads)
teamRouter.post('/leads', requireTeamSession, requireTeamCsrf, upload.array('documents', 8), createTeamLead)
