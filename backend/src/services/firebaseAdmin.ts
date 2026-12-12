import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errorHandler.js'
import { logger } from '../utils/logger.js'
import { normalizeFirebasePrivateKey } from './firebasePrivateKey.js'

const appName = 'dhanvia-partner-google-auth'

export function getFirebaseAdminAuth() {
  const { firebaseProjectId, firebaseClientEmail, firebasePrivateKey } = env
  if (!firebaseProjectId || !firebaseClientEmail || !firebasePrivateKey) {
    throw new HttpError(503, 'Google sign-in is not configured. Please contact Dhanvia support.')
  }

  let app = getApps().find((current) => current.name === appName)
  if (!app) {
    try {
      app = initializeApp({
        credential: cert({
          projectId: firebaseProjectId,
          clientEmail: firebaseClientEmail,
          privateKey: normalizeFirebasePrivateKey(firebasePrivateKey),
        }),
        projectId: firebaseProjectId,
      }, appName)
    } catch (error) {
      logger.error('Firebase Admin initialization failed', { error })
      throw new HttpError(503, 'Google sign-in is temporarily unavailable. Please contact Dhanvia support.')
    }
  }

  return getAuth(app)
}
