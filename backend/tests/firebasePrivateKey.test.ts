import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeFirebasePrivateKey } from '../src/services/firebasePrivateKey.ts'

const pem = '-----BEGIN PRIVATE KEY-----\nAQIDBA==\n-----END PRIVATE KEY-----'

test('preserves a multiline Firebase private key', () => {
  assert.equal(normalizeFirebasePrivateKey(pem), pem)
})

test('removes surrounding quotes and expands escaped newlines', () => {
  const escaped = '"-----BEGIN PRIVATE KEY-----\\nAQIDBA==\\n-----END PRIVATE KEY-----"'
  assert.equal(normalizeFirebasePrivateKey(escaped), pem)
})

test('normalizes double-escaped newlines and Windows line endings', () => {
  const doubleEscaped = "'-----BEGIN PRIVATE KEY-----\\\\nAQIDBA==\\\\n-----END PRIVATE KEY-----'"
  assert.equal(normalizeFirebasePrivateKey(doubleEscaped), pem)
  assert.equal(normalizeFirebasePrivateKey(pem.replace(/\n/g, '\r\n')), pem)
})
