import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errorHandler.js'
import { logger } from '../utils/logger.js'

const appName = 'dhanvia-partner-google-auth'

export function getFirebaseAdminAuth() {
  const { firebaseProjectId } = env
  if (!firebaseProjectId) {
    throw new HttpError(503, 'Google sign-in is not configured. Please contact Dhanvia support.')
  }

  let app = getApps().find((current) => current.name === appName)
  if (!app) {
    try {
      app = initializeApp({ projectId: firebaseProjectId }, appName)
    } catch (error) {
      logger.error('Firebase Admin initialization failed', { error })
      throw new HttpError(503, 'Google sign-in is temporarily unavailable. Please contact Dhanvia support.')
    }
  }

  return getAuth(app)
}
