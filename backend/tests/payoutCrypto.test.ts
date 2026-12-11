import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decryptPayoutDetails,
  decryptTeamPartnerValue,
  decryptTeamProfileFile,
  encryptPayoutDetails,
  encryptTeamAadhaarNumber,
  encryptTeamPartnerValue,
  encryptTeamProfileFile,
} from '../src/utils/payoutCrypto.ts'

const key = Buffer.alloc(32, 7)
const details = {
  beneficiaryName: 'Test Partner',
  accountNumber: '123456789012',
  bankName: 'Example Bank',
  ifsc: 'EXAM0001234',
}

test('encrypts payout details and decrypts them with the same key', () => {
  const encrypted = encryptPayoutDetails(details, key)
  assert.notEqual(encrypted, JSON.stringify(details))
  assert.deepEqual(decryptPayoutDetails<typeof details>(encrypted, key), details)
})

test('rejects tampered encrypted payout details', () => {
  const parts = encryptPayoutDetails(details, key).split('.')
  const ciphertext = Buffer.from(parts[2], 'base64url')
  ciphertext[0] ^= 1
  parts[2] = ciphertext.toString('base64url')
  assert.throws(() => decryptPayoutDetails(parts.join('.'), key))
})

test('encrypts Aadhaar values with a partner-specific key', () => {
  const encrypted = encryptTeamAadhaarNumber('234567890123', key, 'partner-a')
  assert.notEqual(encrypted, '234567890123')
  assert.equal(decryptTeamPartnerValue<string>(encrypted, key, 'partner-a', 'aadhaar-number'), '234567890123')
  assert.throws(() => decryptTeamPartnerValue<string>(encrypted, key, 'partner-b', 'aadhaar-number'))
})

test('encrypts payout details with partner-specific keys and reads legacy ciphertext', () => {
  const encrypted = encryptTeamPartnerValue(details, key, 'partner-a', 'payout-details')
  assert.deepEqual(decryptTeamPartnerValue<typeof details>(encrypted, key, 'partner-a', 'payout-details'), details)
  assert.throws(() => decryptTeamPartnerValue<typeof details>(encrypted, key, 'partner-b', 'payout-details'))
  assert.deepEqual(decryptTeamPartnerValue<typeof details>(encryptPayoutDetails(details, key), key, 'partner-a', 'payout-details'), details)
})

test('encrypts profile files at rest with partner-specific keys', () => {
  const file = Buffer.from('private partner profile file')
  const encrypted = encryptTeamProfileFile(file, key, 'partner-a')
  assert.notDeepEqual(encrypted, file)
  assert.deepEqual(decryptTeamProfileFile(encrypted, key, 'partner-a'), file)
  assert.throws(() => decryptTeamProfileFile(encrypted, key, 'partner-b'))
})

test('continues to decrypt previously encrypted profile files', () => {
  const file = Buffer.from('legacy encrypted partner profile file')
  assert.deepEqual(decryptTeamProfileFile(encryptTeamProfileFile(file, key), key), file)
})

test('rejects tampered encrypted profile files', () => {
  const encrypted = encryptTeamProfileFile(Buffer.from('private'), key, 'partner-a')
  encrypted[28] ^= 1
  assert.throws(() => decryptTeamProfileFile(encrypted, key, 'partner-a'))
})
