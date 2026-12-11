import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

export type TeamEncryptionPurpose = 'aadhaar-number' | 'lead-documents' | 'payout-details' | 'profile-files'

const scopedFilePrefix = Buffer.from('DTV2')

export function encryptPayoutDetails(value: unknown, key: Buffer): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.')
}

export function decryptPayoutDetails<T>(value: string, key: Buffer): T {
  const [encodedIv, encodedTag, encodedData, ...extra] = value.split('.')
  if (!encodedIv || !encodedTag || !encodedData || extra.length > 0) {
    throw new Error('Stored payout details have an invalid encrypted format.')
  }
  const iv = Buffer.from(encodedIv, 'base64url')
  const tag = Buffer.from(encodedTag, 'base64url')
  const encrypted = Buffer.from(encodedData, 'base64url')
  if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
    throw new Error('Stored payout details have invalid encrypted data.')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  return JSON.parse(decrypted) as T
}

export function deriveTeamPartnerKey(key: Buffer, teamMemberId: string, purpose: TeamEncryptionPurpose): Buffer {
  return createHmac('sha256', key).update(`dhanvia:team-partner:${teamMemberId}:${purpose}:v1`).digest()
}

export function encryptTeamPartnerValue(
  value: unknown,
  key: Buffer,
  teamMemberId: string,
  purpose: TeamEncryptionPurpose,
): string {
  return `v2.${encryptPayoutDetails(value, deriveTeamPartnerKey(key, teamMemberId, purpose))}`
}

export function decryptTeamPartnerValue<T>(
  value: string,
  key: Buffer,
  teamMemberId: string,
  purpose: TeamEncryptionPurpose,
): T {
  if (!value.startsWith('v2.')) return decryptPayoutDetails<T>(value, key)
  return decryptPayoutDetails<T>(value.slice(3), deriveTeamPartnerKey(key, teamMemberId, purpose))
}

export function encryptTeamAadhaarNumber(value: string, key: Buffer, teamMemberId: string): string {
  return encryptTeamPartnerValue(value, key, teamMemberId, 'aadhaar-number')
}

export function encryptTeamProfileFile(
  value: Buffer,
  key: Buffer,
  teamMemberId?: string,
  purpose: 'lead-documents' | 'profile-files' = 'profile-files',
): Buffer {
  const fileKey = teamMemberId
    ? deriveTeamPartnerKey(key, teamMemberId, purpose)
    : createHmac('sha256', key).update('dhanvia:team-profile-files:v1').digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', fileKey, iv)
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()])
  const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted])
  return teamMemberId ? Buffer.concat([scopedFilePrefix, payload]) : payload
}

export function decryptTeamProfileFile(
  value: Buffer,
  key: Buffer,
  teamMemberId?: string,
  purpose: 'lead-documents' | 'profile-files' = 'profile-files',
): Buffer {
  const scoped = value.subarray(0, scopedFilePrefix.length).equals(scopedFilePrefix)
  if (scoped && !teamMemberId) throw new Error('Partner identity is required to decrypt this file.')
  const payload = scoped ? value.subarray(scopedFilePrefix.length) : value
  if (payload.length < 29) throw new Error('Stored partner profile file has invalid encrypted data.')
  const fileKey = scoped && teamMemberId
    ? deriveTeamPartnerKey(key, teamMemberId, purpose)
    : createHmac('sha256', key).update('dhanvia:team-profile-files:v1').digest()
  const iv = payload.subarray(0, 12)
  const tag = payload.subarray(12, 28)
  const encrypted = payload.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', fileKey, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()])
}
