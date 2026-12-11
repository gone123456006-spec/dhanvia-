import { Router } from 'express'
import multer from 'multer'
import {
  createTeamLead,
  downloadTeamLeadDocument,
  downloadTeamProfileFile,
  getTeamEarnings,
  getTeamSession,
  listTeamLeads,
  listTeamPartnerNotifications,
  logoutTeam,
  markTeamPartnerNotificationRead,
  saveTeamPayoutDetails,
  saveTeamProfile,
  authenticateTeamWithGoogle,
  updateTeamLead,
  withdrawTeamLead,
} from '../controllers/team.controller.js'
import {
  downloadTeamTrainingGuidePdf,
  downloadTeamTrainingPdf,
  listTeamTraining,
} from '../controllers/partnerTraining.controller.js'
import { requireTeamCsrf, requireTeamSession } from '../middleware/teamAuth.js'
import { teamGoogleAuthLimiter } from '../middleware/rateLimits.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 8 },
})

export const teamRouter = Router()

teamRouter.post('/google-auth', teamGoogleAuthLimiter, requireTeamCsrf, authenticateTeamWithGoogle)
teamRouter.get('/session', requireTeamSession, getTeamSession)
teamRouter.get('/training', requireTeamSession, listTeamTraining)
teamRouter.get('/training/:id/file', requireTeamSession, downloadTeamTrainingPdf)
teamRouter.get('/training/:id/pdf', requireTeamSession, downloadTeamTrainingGuidePdf)
teamRouter.post('/logout', requireTeamSession, requireTeamCsrf, logoutTeam)
teamRouter.put(
  '/profile',
  requireTeamSession,
  requireTeamCsrf,
  upload.fields([
    { name: 'profilePhoto', maxCount: 1 },
    { name: 'aadhaarPdf', maxCount: 1 },
    { name: 'aadhaarFront', maxCount: 1 },
    { name: 'aadhaarBack', maxCount: 1 },
  ]),
  saveTeamProfile,
)
teamRouter.get('/profile/files/:kind', requireTeamSession, downloadTeamProfileFile)
teamRouter.get('/leads', requireTeamSession, listTeamLeads)
teamRouter.get('/leads/:id/documents/:documentId/file', requireTeamSession, downloadTeamLeadDocument)
teamRouter.get('/notifications', requireTeamSession, listTeamPartnerNotifications)
teamRouter.post('/notifications/:id/read', requireTeamSession, requireTeamCsrf, markTeamPartnerNotificationRead)
teamRouter.get('/earnings', requireTeamSession, getTeamEarnings)
teamRouter.put('/payout-details', requireTeamSession, requireTeamCsrf, saveTeamPayoutDetails)
teamRouter.post('/leads', requireTeamSession, requireTeamCsrf, upload.array('documents', 8), createTeamLead)
teamRouter.patch('/leads/:id', requireTeamSession, requireTeamCsrf, upload.array('documents', 8), updateTeamLead)
teamRouter.post('/leads/:id/withdraw', requireTeamSession, requireTeamCsrf, withdrawTeamLead)
