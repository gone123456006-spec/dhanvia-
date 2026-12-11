import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canWithdrawTeamLead,
  getTeamLeadTrackingUpdateError,
  teamLeadTrackingStatuses,
} from '../src/domain/teamLeadTracking.ts'
import { teamLeadTrackingUpdateSchema } from '../src/validation/schemas.ts'

test('accepts all five partner tracking statuses', () => {
  for (const status of teamLeadTrackingStatuses) {
    assert.equal(teamLeadTrackingUpdateSchema.safeParse({ status, remark: 'Update' }).success, true)
  }
})

test('allows admins to update early stages and requires remarks for same-stage updates', () => {
  assert.equal(getTeamLeadTrackingUpdateError('verification_pending', 'verification_confirmed', false, ''), null)
  assert.deepEqual(
    getTeamLeadTrackingUpdateError('verification_confirmed', 'verification_confirmed', false, ''),
    { status: 400, message: 'Add a partner-visible remark for this update.' },
  )
})

test('requires a verified commission before disbursed or earned stages can be updated', () => {
  assert.deepEqual(
    getTeamLeadTrackingUpdateError('loan_processing', 'loan_disbursed', false, 'Disbursed'),
    { status: 409, message: 'Confirm the completed loan and disbursed amount before updating this stage.' },
  )
  assert.deepEqual(
    getTeamLeadTrackingUpdateError('loan_disbursed', 'commission_earned', true, 'Commission'),
    { status: 409, message: 'Commission is earned automatically when the completed loan is verified as disbursed.' },
  )
})

test('allows notes on verified final stages but prevents moving a disbursed lead backward', () => {
  assert.equal(getTeamLeadTrackingUpdateError('loan_disbursed', 'loan_disbursed', true, 'Payment in review'), null)
  assert.equal(getTeamLeadTrackingUpdateError('commission_earned', 'commission_earned', true, 'Approved'), null)
  assert.deepEqual(
    getTeamLeadTrackingUpdateError('commission_earned', 'loan_processing', true, 'Processing'),
    { status: 409, message: 'A disbursed lead cannot be moved back to an earlier tracking step.' },
  )
})

test('only permits withdrawal of untouched, unprocessed partner referrals', () => {
  const pendingReferral = {
    leadStage: 'new',
    leadStatus: 'new',
    archived: false,
    hasCommission: false,
    trackingStatus: 'verification_pending' as const,
    trackingUpdateCount: 1,
  }
  assert.equal(canWithdrawTeamLead(pendingReferral), true)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, leadStatus: 'processing' }), false)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, trackingUpdateCount: 2 }), false)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, hasCommission: true }), false)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, archived: true }), false)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, trackingStatus: 'verification_confirmed' }), false)
  assert.equal(canWithdrawTeamLead({ ...pendingReferral, withdrawnAt: new Date() }), false)
})
