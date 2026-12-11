export const teamLeadTrackingStatuses = [
  'verification_pending',
  'verification_confirmed',
  'loan_processing',
  'loan_disbursed',
  'commission_earned',
] as const

export const teamLeadManualStatuses = [
  'verification_pending',
  'verification_confirmed',
  'loan_processing',
  'loan_disbursed',
  'commission_earned',
] as const

export type TeamLeadTrackingStatus = (typeof teamLeadTrackingStatuses)[number]

export const teamLeadTrackingLabels: Record<TeamLeadTrackingStatus, string> = {
  verification_pending: 'Verification & Eligibility Checking',
  verification_confirmed: 'Verification Confirmed',
  loan_processing: 'Loan in Process',
  loan_disbursed: 'Loan Successfully Disbursed',
  commission_earned: 'Commission Earned',
}

export function getTeamLeadTrackingUpdateError(
  currentStatus: TeamLeadTrackingStatus,
  nextStatus: TeamLeadTrackingStatus,
  hasCommission: boolean,
  remark: string,
): { status: 400 | 409; message: string } | null {
  const hasRemark = Boolean(remark.trim())
  if (nextStatus === 'loan_disbursed') {
    if (currentStatus !== 'loan_disbursed' || !hasCommission) {
      return { status: 409, message: 'Confirm the completed loan and disbursed amount before updating this stage.' }
    }
    if (!hasRemark) return { status: 400, message: 'Enter a partner-visible update.' }
  } else if (nextStatus === 'commission_earned') {
    if (currentStatus !== 'commission_earned' || !hasCommission) {
      return { status: 409, message: 'Commission is earned automatically when the completed loan is verified as disbursed.' }
    }
    if (!hasRemark) return { status: 400, message: 'Enter a partner-visible update.' }
  } else if (currentStatus === 'loan_disbursed' || currentStatus === 'commission_earned') {
    return { status: 409, message: 'A disbursed lead cannot be moved back to an earlier tracking step.' }
  }
  if (nextStatus === currentStatus && !hasRemark) {
    return { status: 400, message: 'Add a partner-visible remark for this update.' }
  }
  return null
}

export function canWithdrawTeamLead(input: {
  leadStage: string
  leadStatus: string
  archived: boolean
  hasCommission: boolean
  trackingStatus?: TeamLeadTrackingStatus
  trackingUpdateCount: number
  withdrawnAt?: Date | null
}): boolean {
  return input.leadStage === 'new'
    && input.leadStatus === 'new'
    && !input.archived
    && !input.hasCommission
    && !input.withdrawnAt
    && (!input.trackingStatus || input.trackingStatus === 'verification_pending')
    && input.trackingUpdateCount <= 1
}
