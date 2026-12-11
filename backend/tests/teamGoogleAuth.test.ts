import assert from 'node:assert/strict'
import test from 'node:test'
import { teamGoogleAuthSchema, teamPartnerProfileSchema } from '../src/validation/schemas.ts'

const validGoogleSignup = {
  mode: 'signup',
  idToken: 'firebase-id-token',
  email: 'partner@gmail.com',
  name: 'Partner Name',
  phone: '9876543210',
}

test('validates Google partner signup details and permits existing-account sign-in', () => {
  assert.equal(teamGoogleAuthSchema.safeParse(validGoogleSignup).success, true)
  assert.equal(teamGoogleAuthSchema.safeParse({
    mode: 'login',
    idToken: 'firebase-id-token',
    email: 'partner@gmail.com',
  }).success, true)
})

test('requires an ID token, Gmail address, and complete signup profile fields', () => {
  assert.equal(teamGoogleAuthSchema.safeParse({ ...validGoogleSignup, idToken: '' }).success, false)
  assert.equal(teamGoogleAuthSchema.safeParse({ ...validGoogleSignup, email: 'partner@example.com' }).success, false)
  assert.equal(teamGoogleAuthSchema.safeParse({ ...validGoogleSignup, phone: undefined }).success, false)
  assert.equal(teamGoogleAuthSchema.safeParse({ ...validGoogleSignup, name: undefined }).success, false)
})

test('validates required partner location and optional replacement Aadhaar number', () => {
  const profile = { name: 'Partner Name', phone: '9876543210', state: 'Bihar', district: 'Patna' }
  assert.equal(teamPartnerProfileSchema.safeParse(profile).success, true)
  assert.equal(teamPartnerProfileSchema.safeParse({ ...profile, aadhaarNumber: '234567890123' }).success, true)
  assert.equal(teamPartnerProfileSchema.safeParse({ ...profile, state: 'Narnia' }).success, false)
  assert.equal(teamPartnerProfileSchema.safeParse({ ...profile, district: '' }).success, false)
  assert.equal(teamPartnerProfileSchema.safeParse({ ...profile, aadhaarNumber: '123' }).success, false)
})
