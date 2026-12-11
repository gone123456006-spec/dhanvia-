import assert from 'node:assert/strict'
import test from 'node:test'
import { getTeamPartnerAadhaarMode, isTeamPartnerProfileComplete } from '../src/domain/teamPartnerProfile.js'

const completeProfile = {
  name: 'Partner',
  email: 'partner@gmail.com',
  phone: '+919876543210',
  state: 'Bihar',
  district: 'Patna',
  aadhaarNumberEncrypted: 'encrypted',
  profilePhoto: {},
}

test('partner profile needs all identity details, a photo, and both Aadhaar sides or one PDF', () => {
  assert.equal(isTeamPartnerProfileComplete({}), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, aadhaarNumberEncrypted: null }), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, state: '' }), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, district: '' }), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, profilePhoto: null }), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, aadhaarFront: {} }), false)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, aadhaarFront: {}, aadhaarBack: {} }), true)
  assert.equal(isTeamPartnerProfileComplete({ ...completeProfile, aadhaarPdf: {} }), true)
})

test('Aadhaar upload mode is only complete for a PDF or a front-and-back pair', () => {
  assert.equal(getTeamPartnerAadhaarMode({ aadhaarFront: {} }), null)
  assert.equal(getTeamPartnerAadhaarMode({ aadhaarFront: {}, aadhaarBack: {} }), 'front_back')
  assert.equal(getTeamPartnerAadhaarMode({ aadhaarPdf: {} }), 'pdf')
})
