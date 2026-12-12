import assert from 'node:assert/strict'
import test from 'node:test'

process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/firebase-admin-test'
process.env.FIREBASE_PROJECT_ID = 'firebase-admin-test'
process.env.FIREBASE_CLIENT_EMAIL = 'not-an-email'
process.env.FIREBASE_PRIVATE_KEY = 'not-a-valid-private-key'

const { getFirebaseAdminAuth } = await import('../src/services/firebaseAdmin.ts')

test('Firebase ID-token verification does not require service-account credentials', async () => {
  const auth = getFirebaseAdminAuth()

  await assert.rejects(auth.verifyIdToken('not-a-firebase-id-token'), (error: unknown) => {
    return typeof error === 'object'
      && error !== null
      && 'code' in error
      && error.code === 'auth/argument-error'
  })
})
