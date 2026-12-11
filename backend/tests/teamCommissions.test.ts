import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateTeamCommission, summarizeTeamCommissions } from '../src/services/teamCommissions.ts'
import { teamCommissionRejectionSchema, teamCommissionVerificationSchema } from '../src/validation/schemas.ts'

test('calculates 3% of the verified disbursed amount to the nearest paise', () => {
  assert.equal(calculateTeamCommission(1234.56), 37.04)
  assert.equal(calculateTeamCommission(100), 3)
})

test('rejects invalid disbursed amounts', () => {
  assert.throws(() => calculateTeamCommission(0), RangeError)
  assert.throws(() => calculateTeamCommission(-1), RangeError)
  assert.throws(() => calculateTeamCommission(Number.NaN), RangeError)
  assert.throws(() => calculateTeamCommission(Number.POSITIVE_INFINITY), RangeError)
})

test('validates disbursed amounts as positive currency with at most two decimals', () => {
  assert.equal(teamCommissionVerificationSchema.parse({ disbursedAmount: '1234.56' }).disbursedAmount, 1234.56)
  assert.equal(teamCommissionVerificationSchema.safeParse({ disbursedAmount: '1234.567' }).success, false)
  assert.equal(teamCommissionVerificationSchema.safeParse({ disbursedAmount: 0 }).success, false)
})

test('summarizes pending, approved, paid, and rejected commissions separately', () => {
  assert.deepEqual(summarizeTeamCommissions([
    { commissionAmount: 10, status: 'pending_approval' },
    { commissionAmount: 20, status: 'ready_for_payout' },
    { commissionAmount: 30, status: 'paid' },
    { commissionAmount: 40, status: 'rejected' },
  ]), { totalEarned: 60, pending: 10, approved: 20, totalPaid: 30 })
})

test('requires a reason to reject a commission', () => {
  assert.equal(teamCommissionRejectionSchema.safeParse({ reason: 'Missing disbursal proof' }).success, true)
  assert.equal(teamCommissionRejectionSchema.safeParse({ reason: 'No' }).success, false)
})
