import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errorHandler.js'

const appName = 'dhanvia-partner-google-auth'

export function getFirebaseAdminAuth() {
  const { firebaseProjectId, firebaseClientEmail, firebasePrivateKey } = env
  if (!firebaseProjectId || !firebaseClientEmail || !firebasePrivateKey) {
    throw new HttpError(503, 'Google sign-in is not configured. Please contact Dhanvia support.')
  }

  const app = getApps().find((current) => current.name === appName) ?? initializeApp({
    credential: cert({
      projectId: firebaseProjectId,
      clientEmail: firebaseClientEmail,
      privateKey: firebasePrivateKey.replace(/\\n/g, '\n'),
    }),
    projectId: firebaseProjectId,
  }, appName)

  return getAuth(app)
}
