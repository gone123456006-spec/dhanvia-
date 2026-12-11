export const TEAM_COMMISSION_RATE = 3

export interface TeamCommissionSummary {
  totalEarned: number
  pending: number
  approved: number
  totalPaid: number
}

export function calculateTeamCommission(disbursedAmount: number): number {
  if (!Number.isFinite(disbursedAmount) || disbursedAmount <= 0) {
    throw new RangeError('Disbursed amount must be greater than zero.')
  }
  return Math.round(disbursedAmount * TEAM_COMMISSION_RATE) / 100
}

export function summarizeTeamCommissions(
  commissions: Array<{ commissionAmount: number; status: string }>,
): TeamCommissionSummary {
  const sum = (statuses: string[]) => commissions
    .filter((commission) => statuses.includes(commission.status))
    .reduce((total, commission) => total + commission.commissionAmount, 0)
  const round = (amount: number) => Math.round(amount * 100) / 100
  const pending = round(sum(['pending_approval']))
  const approved = round(sum(['awaiting_bank_details', 'ready_for_payout']))
  const totalPaid = round(sum(['paid']))
  return {
    totalEarned: round(pending + approved + totalPaid),
    pending,
    approved,
    totalPaid,
  }
}
