import { getApps, initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'

const appName = 'dhanvia-partner-google-auth'

function getFirebaseApp() {
  const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDx0y9zfMSSiTkP_IcafMr6tFpuPy4uOF8',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'pranavone-d3ec9.firebaseapp.com',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'pranavone-d3ec9',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'pranavone-d3ec9.firebasestorage.app',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '83067141600',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:83067141600:web:6ec17f1ecc421a73d03f85',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-V0SHJ21XN1',
  }

  return getApps().find((app) => app.name === appName) ?? initializeApp(firebaseConfig, appName)
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const credential = await signInWithPopup(getAuth(getFirebaseApp()), provider)
  const email = credential.user.email
  if (!email) throw new Error('Google did not provide an email address. Please try another Google account.')
  return {
    idToken: await credential.user.getIdToken(),
    displayName: credential.user.displayName ?? '',
    email,
  }
}

export async function signOutFromGoogle() {
  const app = getApps().find((current) => current.name === appName)
  if (app) await signOut(getAuth(app))
}
