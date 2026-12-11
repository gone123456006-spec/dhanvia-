import { useState, type FormEvent } from 'react'
import { DateRange } from '../components/DateRange'
import { PageHeader } from '../components/Layout'
import { StageBadge, StatusBadge } from '../components/badges'
import { Avatar, Badge, Button, Card, Drawer, EmptyState, ErrorState, Field, IconButton, Input, Pagination, ProgressBar, Select, Skeleton, Toggle } from '../components/ui'
import { useConfirm, useSession, useToast } from '../context/contexts'
import { api, ApiError, qs } from '../lib/api'
import { effectivePermissions, permissionGroups, permissionLabels } from '../lib/constants'
import { defaultRange, formatCurrency, formatDate, formatDuration, formatNumber, formatPercent, formatRelative } from '../lib/format'
import { useQuery } from '../lib/hooks'
import { navigate } from '../lib/router'
import type {
  CustomRole,
  Paged,
  PermissionKey,
  Role,
  TeamPartnerApplication,
  TeamPartnerCommission,
  TeamPartnerCommissionData,
  TeamPartnerReferral,
  TeamPartnerTrackingStatus,
  User,
} from '../lib/types'
import { AccessSummary } from './RolesPage'

interface PerformanceRow {
  id: string
  name: string
  employeeCode: string
  role: Role
  dailyCallTarget: number
  callsToday: number
  targetProgress: number
  calls: number
  connected: number
  connectRate: number
  talkTime: number
  followUps: number
  interested: number
  conversions: number
  revenue: number
  leadsAssigned: number
  conversionRate: number
  openLeads: number
  hotLeads: number
  openTasks: number
  overdueTasks: number
}

const partnerTrackingLabels: Record<TeamPartnerTrackingStatus, string> = {
  verification_pending: 'Verification & Eligibility Checking',
  verification_confirmed: 'Verification Confirmed',
  loan_processing: 'Loan in Process',
  loan_disbursed: 'Loan Successfully Disbursed',
  commission_earned: 'Commission Earned',
}

const editablePartnerTrackingStatuses: TeamPartnerTrackingStatus[] = [
  'verification_pending',
  'verification_confirmed',
  'loan_processing',
]

export function TeamPage({ section = 'team' }: { section?: 'team' | 'partners' }) {
  const isPartnerSection = section === 'partners'
  const { meta } = useSession()
  const toast = useToast()
  const confirm = useConfirm()
  const isSuperAdmin = meta.capabilities.isSuperAdmin
  const [range, setRange] = useState(defaultRange)
  const performance = useQuery(`team:${range.from}:${range.to}`, () => api.get<{ rows: PerformanceRow[] }>(`/admin/team/performance${qs(range)}`), { pollMs: 120_000, enabled: !isPartnerSection })
  const users = useQuery('users', () => api.get<{ items: User[] }>('/admin/users'), { enabled: isSuperAdmin && !isPartnerSection })
  const partners = useQuery('team-partners', () => api.get<{ items: TeamPartnerApplication[] }>('/admin/team-partners'), { enabled: isSuperAdmin && isPartnerSection })
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [selectedPartner, setSelectedPartner] = useState<TeamPartnerApplication | null>(null)

  const rows = performance.data?.rows ?? []
  const roleNames = new Map((users.data?.items ?? []).filter((user) => user.customRoleName).map((user) => [user.id, user.customRoleName as string]))
  const totals = rows.reduce((sum, row) => ({
    calls: sum.calls + row.calls,
    connected: sum.connected + row.connected,
    conversions: sum.conversions + row.conversions,
    revenue: sum.revenue + row.revenue,
    overdue: sum.overdue + row.overdueTasks,
  }), { calls: 0, connected: 0, conversions: 0, revenue: 0, overdue: 0 })

  async function approvePartner(partner: TeamPartnerApplication) {
    try {
      await api.post<{ message: string }>(`/admin/team-partners/${partner.id}/approve`, {})
      toast.success(`${partner.name} approved`)
      await partners.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
    }
  }

  async function rejectPartner(partner: TeamPartnerApplication) {
    const reason = await confirm({
      title: `Reject ${partner.name}`,
      message: 'This partner will not be able to submit leads. You can approve them again later.',
      confirmLabel: 'Reject partner',
      tone: 'danger',
      input: { label: 'Reason (optional)', placeholder: 'Reason shown only in the admin panel' },
    })
    if (reason === false) return
    try {
      await api.post<{ message: string }>(`/admin/team-partners/${partner.id}/reject`, {
        reason: typeof reason === 'string' ? reason : '',
      })
      toast.success(`${partner.name} rejected`)
      await partners.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
    }
  }

  return (
    <>
      <PageHeader
        title={isPartnerSection ? 'Partner management' : 'Team'}
        description={isPartnerSection
          ? 'Manage partner accounts, lead progress, commissions and payouts.'
          : 'Employee performance and access management.'}
        actions={!isPartnerSection ? <DateRange value={range} onChange={setRange} /> : undefined}
      />

      {!isPartnerSection && (
        <div className="crm-mini-stats">
          <div><span>Calls</span><strong>{formatNumber(totals.calls)}</strong></div>
          <div><span>Connected</span><strong>{formatNumber(totals.connected)}</strong></div>
          <div><span>Conversions</span><strong>{formatNumber(totals.conversions)}</strong></div>
          <div><span>Revenue collected</span><strong className="crm-text-green">{formatCurrency(totals.revenue)}</strong></div>
          <div><span>Overdue tasks</span><strong className={totals.overdue ? 'crm-text-red' : ''}>{formatNumber(totals.overdue)}</strong></div>
        </div>
      )}

      {!isPartnerSection && <Card title="Performance" padded={false}>
        {performance.error && !performance.data ? <ErrorState error={performance.error} onRetry={() => void performance.reload()} /> : !performance.data ? <Skeleton rows={5} /> : rows.length === 0 ? (
          <EmptyState icon="team" title="No active employees" />
        ) : (
          <div className="crm-table-wrap">
            <table className="crm-table crm-table-numeric">
              <thead>
                <tr>
                  <th>Employee</th><th>Today vs target</th><th>Calls</th><th>Connected</th><th>Talk time</th><th>Follow-ups</th>
                  <th>Interested</th><th>Conversions</th><th>Conv. rate</th><th>Revenue</th><th>Workload</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <button type="button" className="crm-person crm-link-plain" onClick={() => navigate(`/admin/leads?assignedTo=${row.id}`)} title="View their leads">
                        <Avatar name={row.name} />
                        <span><strong>{row.name}</strong><small>{row.employeeCode}{row.role === 'super_admin' ? ' · Super Admin' : roleNames.get(row.id) ? ` · ${roleNames.get(row.id)}` : ''}</small></span>
                      </button>
                    </td>
                    <td className="crm-target-cell">
                      <span>{row.callsToday}/{row.dailyCallTarget || '—'}</span>
                      {row.dailyCallTarget > 0 && <ProgressBar value={row.targetProgress} tone={row.targetProgress >= 100 ? 'green' : row.targetProgress >= 50 ? 'amber' : 'red'} />}
                    </td>
                    <td>{formatNumber(row.calls)}</td>
                    <td>{formatNumber(row.connected)} <small className="crm-muted">{formatPercent(row.connectRate)}</small></td>
                    <td>{formatDuration(row.talkTime)}</td>
                    <td>{formatNumber(row.followUps)}</td>
                    <td>{formatNumber(row.interested)}</td>
                    <td>{formatNumber(row.conversions)}</td>
                    <td>{formatPercent(row.conversionRate)} <small className="crm-muted">of {row.leadsAssigned}</small></td>
                    <td>{formatCurrency(row.revenue)}</td>
                    <td>
                      <div className="crm-workload">
                        <span title="Open leads">{row.openLeads} leads</span>
                        <span title="Open tasks">{row.openTasks} tasks</span>
                        {row.overdueTasks > 0 && <Badge tone="red">{row.overdueTasks} overdue</Badge>}
                        {row.hotLeads > 0 && <Badge tone="red">{row.hotLeads} hot</Badge>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>}

      {isPartnerSection && isSuperAdmin && (
        <Card title="Partner applications" padded={false}>
          {partners.error && !partners.data ? <ErrorState error={partners.error} onRetry={() => void partners.reload()} /> : !partners.data ? <Skeleton rows={4} /> : partners.data.items.length === 0 ? (
            <EmptyState icon="team" title="No partner accounts yet" />
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead><tr><th>Partner</th><th>Mobile</th><th>Leads pushed</th><th>Status</th><th>Requested</th><th /></tr></thead>
                <tbody>
                  {partners.data.items.map((partner) => (
                    <tr key={partner.id}>
                      <td><div className="crm-person"><Avatar name={partner.name} /><span><strong>{partner.name}</strong><small>{partner.email}</small></span></div></td>
                      <td>{partner.phone}</td>
                      <td>{formatNumber(partner.leadCount)}</td>
                      <td>{partner.status === 'approved'
                        ? <Badge tone="green" dot>Approved</Badge>
                        : partner.status === 'rejected'
                          ? <Badge tone="red" dot>Rejected</Badge>
                          : <Badge tone="amber" dot>Waiting approval</Badge>}</td>
                      <td>{formatRelative(partner.createdAt)}</td>
                      <td className="crm-row-actions">
                        {partner.status !== 'approved' && (
                          <Button size="sm" variant="primary" onClick={() => void approvePartner(partner)}>Approve</Button>
                        )}
                        {partner.status !== 'rejected' && (
                          <Button size="sm" variant="ghost" onClick={() => void rejectPartner(partner)}>Reject</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {isPartnerSection && isSuperAdmin && (
        <Card title="Partner directory · accounts, lead processing and commissions" padded={false}>
          {partners.error && !partners.data ? <ErrorState error={partners.error} onRetry={() => void partners.reload()} /> : !partners.data ? <Skeleton rows={4} /> : partners.data.items.length === 0 ? (
            <EmptyState title="No partner accounts yet" description="New accounts from the partner portal will appear here." />
          ) : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead><tr><th>Partner</th><th>Phone</th><th>Account</th><th>Referrals</th><th>Joined</th><th /></tr></thead>
                <tbody>
                  {partners.data.items.map((partner) => (
                    <tr key={partner.id}>
                      <td><div className="crm-person"><Avatar name={partner.name} /><span><strong>{partner.name}</strong><small>{partner.email}</small></span></div></td>
                      <td>{partner.phone}</td>
                      <td>{partner.status === 'approved'
                        ? <Badge tone="green" dot>Approved</Badge>
                        : partner.status === 'rejected'
                          ? <Badge tone="red" dot>Rejected</Badge>
                          : <Badge tone="amber" dot>Waiting approval</Badge>}</td>
                      <td>{formatNumber(partner.leadCount)}</td>
                      <td>{formatRelative(partner.createdAt)}</td>
                      <td><Button size="sm" variant="ghost" onClick={() => setSelectedPartner(partner)}>Manage referrals</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {isPartnerSection && selectedPartner && <PartnerDetailsDrawer partner={selectedPartner} onClose={() => setSelectedPartner(null)} />}

      {!isPartnerSection && isSuperAdmin && (
        <Card title="Employees" actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setEditing('new')}>Add employee</Button>} padded={false}>
          {users.error && !users.data ? <ErrorState error={users.error} onRetry={() => void users.reload()} /> : !users.data ? <Skeleton rows={4} /> : (
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead><tr><th>Employee</th><th>Access</th><th>Receives leads</th><th>Daily target</th><th>Last login</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.data.items.map((user) => {
                    const granted = user.role === 'super_admin' ? [] : meta.enums.permissionKeys.filter((key) => effectivePermissions(user.permissions)[key])
                    return (
                      <tr key={user.id} className={user.active ? '' : 'crm-row-muted'}>
                        <td><div className="crm-person"><Avatar name={user.name} /><span><strong>{user.name}</strong><small>{user.employeeCode} · {user.email}</small></span></div></td>
                        <td className="crm-perm-list">
                          {user.role === 'super_admin' ? <Badge tone="violet">Super Admin</Badge>
                            : user.customRoleName ? <Badge tone="blue">{user.customRoleName}</Badge>
                            : <span className="crm-muted" title={granted.map((key) => permissionLabels[key].label).join(', ')}>Sales · {granted.length ? `${granted.length} permission${granted.length > 1 ? 's' : ''}` : 'own leads only'}</span>}
                        </td>
                        <td>{user.acceptsLeads ? 'Yes' : 'No'}</td>
                        <td>{user.dailyCallTarget} calls</td>
                        <td>{user.lastLoginAt ? formatRelative(user.lastLoginAt) : 'Never'}</td>
                        <td>{user.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="gray" dot>Inactive</Badge>}</td>
                        <td className="crm-row-actions">
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/admin/activity?actor=${user.id}`)}>Activity</Button>
                          <IconButton icon="edit" label={`Edit ${user.name}`} onClick={() => setEditing(user)} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {editing && (
        <EmployeeDrawer
          key={editing === 'new' ? 'new' : editing.id}
          user={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void users.reload({ silent: true })
            void performance.reload({ silent: true })
          }}
        />
      )}
    </>
  )
}

function PartnerDetailsDrawer({ partner, onClose }: { partner: TeamPartnerApplication; onClose: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [page, setPage] = useState(1)
  const [disbursedAmounts, setDisbursedAmounts] = useState<Record<string, string>>({})
  const [trackingStatuses, setTrackingStatuses] = useState<Record<string, TeamPartnerTrackingStatus>>({})
  const [trackingRemarks, setTrackingRemarks] = useState<Record<string, string>>({})
  const [paymentReferences, setPaymentReferences] = useState<Record<string, string>>({})
  const [messageSubject, setMessageSubject] = useState('')
  const [partnerMessage, setPartnerMessage] = useState('')
  const [savingAction, setSavingAction] = useState('')
  const leads = useQuery(
    `partner-leads:${partner.id}:${page}`,
    () => api.get<Paged<TeamPartnerReferral>>(`/admin/team-partners/${partner.id}/leads?page=${page}&limit=25`),
  )
  const commissionData = useQuery(
    `partner-commissions:${partner.id}`,
    () => api.get<TeamPartnerCommissionData>(`/admin/team-partners/${partner.id}/commissions`),
  )
  const commissionsByLeadId = new Map(
    (commissionData.data?.commissions ?? [])
      .filter((commission) => commission.lead)
      .map((commission) => [commission.lead!._id, commission]),
  )

  async function verifyCommission(lead: TeamPartnerReferral, current?: TeamPartnerCommission) {
    const disbursedAmount = Number(disbursedAmounts[lead._id] ?? current?.disbursedAmount ?? '')
    if (!Number.isFinite(disbursedAmount) || disbursedAmount <= 0) {
      toast.error('Enter the actual amount disbursed before verifying.')
      return
    }
    setSavingAction(`verify:${lead._id}`)
    try {
      await api.post(`/admin/team-partners/${partner.id}/leads/${lead._id}/commission`, {
        disbursedAmount,
        ...(trackingRemarks[lead._id]?.trim() ? { remark: trackingRemarks[lead._id].trim() } : {}),
      })
      toast.success(`Loan disbursed and commission earned: ${formatCurrency(disbursedAmount * 0.03)} pending admin approval.`)
      setTrackingStatuses({ ...trackingStatuses, [lead._id]: 'commission_earned' })
      setTrackingRemarks({ ...trackingRemarks, [lead._id]: '' })
      await Promise.all([leads.reload({ silent: true }), commissionData.reload({ silent: true })])
    } catch (caught) {
      toast.error(caught)
      await Promise.all([leads.reload({ silent: true }), commissionData.reload({ silent: true })])
    } finally {
      setSavingAction('')
    }
  }

  async function updatePartnerLeadTracking(lead: TeamPartnerReferral) {
    const status = trackingStatuses[lead._id] ?? lead.tracking?.status ?? 'verification_pending'
    const remark = trackingRemarks[lead._id]?.trim() ?? ''
    if ((status === 'loan_disbursed' || status === 'commission_earned') && !remark) {
      toast.error('Add a partner-visible remark for this update.')
      return
    }
    setSavingAction(`tracking:${lead._id}`)
    try {
      await api.patch(`/admin/team-partners/${partner.id}/leads/${lead._id}/tracking`, { status, remark })
      toast.success('Partner lead progress updated and notification sent.')
      setTrackingStatuses({ ...trackingStatuses, [lead._id]: status })
      setTrackingRemarks({ ...trackingRemarks, [lead._id]: '' })
      await leads.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
      const nextStatuses = { ...trackingStatuses }
      delete nextStatuses[lead._id]
      setTrackingStatuses(nextStatuses)
      await leads.reload({ silent: true })
    } finally {
      setSavingAction('')
    }
  }

  async function recordPayout(commission: TeamPartnerCommission) {
    const paymentReference = paymentReferences[commission.id]?.trim()
    if (!paymentReference) {
      toast.error('Enter the bank transfer reference.')
      return
    }
    setSavingAction(`payout:${commission.id}`)
    try {
      await api.post(`/admin/team-partners/${partner.id}/commissions/${commission.id}/payout`, { paymentReference })
      toast.success('Payout recorded and partner notified.')
      await commissionData.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
      await commissionData.reload({ silent: true })
    } finally {
      setSavingAction('')
    }
  }

  async function approveCommission(commission: TeamPartnerCommission) {
    setSavingAction(`approve:${commission.id}`)
    try {
      await api.post(`/admin/team-partners/${partner.id}/commissions/${commission.id}/approve`, {})
      toast.success('Commission approved and partner notified.')
      await commissionData.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
      await commissionData.reload({ silent: true })
    } finally {
      setSavingAction('')
    }
  }

  async function rejectCommission(commission: TeamPartnerCommission) {
    const reason = await confirm({
      title: 'Reject commission',
      message: `Reject the ${formatCurrency(commission.commissionAmount)} commission for ${commission.lead?.name ?? 'this referral'}? The partner will be emailed.`,
      confirmLabel: 'Reject commission',
      tone: 'danger',
      input: { label: 'Reason (required)', placeholder: 'Explain why this commission is rejected' },
    })
    if (reason === false) return
    if (typeof reason !== 'string' || reason.trim().length < 3) {
      toast.error('Enter a rejection reason of at least 3 characters.')
      return
    }
    setSavingAction(`reject:${commission.id}`)
    try {
      await api.post(`/admin/team-partners/${partner.id}/commissions/${commission.id}/reject`, { reason: reason.trim() })
      toast.success('Commission rejected and partner notified.')
      await commissionData.reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
      await commissionData.reload({ silent: true })
    } finally {
      setSavingAction('')
    }
  }

  async function sendPartnerMessage(event: FormEvent) {
    event.preventDefault()
    setSavingAction('message')
    try {
      await api.post(`/admin/team-partners/${partner.id}/messages`, { subject: messageSubject, message: partnerMessage })
      toast.success('Email sent to the partner.')
      setMessageSubject('')
      setPartnerMessage('')
    } catch (caught) {
      toast.error(caught)
    } finally {
      setSavingAction('')
    }
  }

  return (
    <Drawer open onClose={onClose} title={partner.name} subtitle="Update five-step lead progress, verify disbursements, approve commissions and record payouts" className="crm-drawer-fullscreen" overlayClassName="crm-drawer-with-sidebar">
      <div className="crm-stack">
        <Card title="Partner details">
          <dl className="crm-dl">
            <div><dt>Email</dt><dd>{partner.email}</dd></div>
            <div><dt>Phone</dt><dd>{partner.phone}</dd></div>
            <div><dt>Account status</dt><dd>{partner.status === 'approved' ? 'Approved' : partner.status === 'rejected' ? 'Rejected' : 'Waiting approval'}</dd></div>
            <div><dt>Joined</dt><dd>{formatRelative(partner.createdAt)}</dd></div>
            {partner.approvedAt && <div><dt>Approved</dt><dd>{formatRelative(partner.approvedAt)}</dd></div>}
            {partner.rejectionReason && <div><dt>Rejection reason</dt><dd>{partner.rejectionReason}</dd></div>}
          </dl>
        </Card>
        <Card title="Partner commissions">
          {commissionData.error && !commissionData.data ? <ErrorState error={commissionData.error} onRetry={() => void commissionData.reload()} /> : !commissionData.data ? <Skeleton rows={3} /> : (
            <>
              <div className="crm-mini-stats">
                <div><span>Total earnings</span><strong>{formatCurrency(commissionData.data.commissions.filter((item) => item.status !== 'rejected').reduce((sum, item) => sum + item.commissionAmount, 0))}</strong></div>
                <div><span>Pending review</span><strong>{formatCurrency(commissionData.data.commissions.filter((item) => item.status === 'pending_approval').reduce((sum, item) => sum + item.commissionAmount, 0))}</strong></div>
                <div><span>Approved</span><strong>{formatCurrency(commissionData.data.commissions.filter((item) => item.status === 'awaiting_bank_details' || item.status === 'ready_for_payout').reduce((sum, item) => sum + item.commissionAmount, 0))}</strong></div>
                <div><span>Paid</span><strong>{formatCurrency(commissionData.data.commissions.filter((item) => item.status === 'paid').reduce((sum, item) => sum + item.commissionAmount, 0))}</strong></div>
              </div>
              <h3 className="crm-subheading">Partner bank details</h3>
              {commissionData.data.payoutDetails ? (
                <dl className="crm-dl">
                  <div><dt>Beneficiary</dt><dd>{commissionData.data.payoutDetails.beneficiaryName}</dd></div>
                  <div><dt>Account</dt><dd>{commissionData.data.payoutDetails.accountNumber}</dd></div>
                  <div><dt>Bank / IFSC</dt><dd>{commissionData.data.payoutDetails.bankName} · {commissionData.data.payoutDetails.ifsc}</dd></div>
                  <div><dt>Account type</dt><dd>{commissionData.data.payoutDetails.accountType}</dd></div>
                  {commissionData.data.payoutDetails.branch && <div><dt>Branch</dt><dd>{commissionData.data.payoutDetails.branch}</dd></div>}
                  {commissionData.data.payoutDetails.upiId && <div><dt>UPI ID</dt><dd>{commissionData.data.payoutDetails.upiId}</dd></div>}
                </dl>
              ) : <p className="crm-muted">The partner has not submitted payment details.</p>}
              <h3 className="crm-subheading">Recorded commissions</h3>
              {commissionData.data.commissions.length === 0 ? <p className="crm-muted">No commission records yet. Mark a partner lead completed, then verify its actual disbursed amount below.</p> : (
                <div className="crm-stack">
                  {commissionData.data.commissions.map((commission) => (
                    <div className="crm-commission-row" key={commission.id}>
                      <div className="crm-commission-heading">
                        <strong>{commission.lead?.leadId ?? 'Partner lead'} · {commission.lead?.name ?? 'Customer'}</strong>
                        <Badge tone={commission.status === 'paid' ? 'green' : commission.status === 'ready_for_payout' ? 'blue' : commission.status === 'rejected' ? 'red' : 'amber'}>
                          {commission.status === 'paid' ? 'Paid' : commission.status === 'rejected' ? 'Rejected' : commission.status === 'pending_approval' ? 'Pending review' : commission.status === 'ready_for_payout' ? 'Approved · ready for payout' : 'Approved · awaiting bank details'}
                        </Badge>
                      </div>
                      <p>Disbursed {formatCurrency(commission.disbursedAmount)} · {commission.commissionRate}% commission · <strong>{formatCurrency(commission.commissionAmount)}</strong></p>
                      {commission.rejectionReason && <small>Rejection reason: {commission.rejectionReason}</small>}
                      {commission.status === 'pending_approval' && (
                        <div className="crm-inline-form">
                          <Button size="sm" variant="primary" loading={savingAction === `approve:${commission.id}`} onClick={() => void approveCommission(commission)}>Approve commission</Button>
                          <Button size="sm" variant="danger" loading={savingAction === `reject:${commission.id}`} onClick={() => void rejectCommission(commission)}>Reject commission</Button>
                        </div>
                      )}
                      {commission.status === 'ready_for_payout' && (
                        <div className="crm-inline-form">
                          <Input
                            aria-label={`Payment reference for ${commission.lead?.leadId ?? 'commission'}`}
                            placeholder="Bank transfer reference"
                            value={paymentReferences[commission.id] ?? ''}
                            onChange={(event) => setPaymentReferences({ ...paymentReferences, [commission.id]: event.target.value })}
                          />
                          <Button size="sm" variant="primary" loading={savingAction === `payout:${commission.id}`} onClick={() => void recordPayout(commission)}>Record paid</Button>
                        </div>
                      )}
                      {commission.status === 'paid' && <small>Paid {commission.paidAt ? formatDate(commission.paidAt) : ''} · Ref: {commission.paymentReference}</small>}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
        <Card title={`Submitted referrals${leads.data ? ` (${leads.data.total})` : ''}`} padded={false}>
          {leads.error && !leads.data ? <ErrorState error={leads.error} onRetry={() => void leads.reload()} /> : !leads.data ? <Skeleton rows={4} /> : leads.data.items.length === 0 ? (
            <EmptyState title="No referrals yet" description="Leads submitted by this partner will appear here." />
          ) : (
            <>
              <div className="crm-table-wrap">
                <table className="crm-table">
                  <thead><tr><th>Lead / customer</th><th>Contact</th><th>Service</th><th>CRM stage</th><th>Status</th><th>Submitted</th><th>Partner lead processing</th><th>Commission verification</th><th /></tr></thead>
                  <tbody>
                    {leads.data.items.map((lead) => {
                      const commission = commissionsByLeadId.get(lead._id)
                      const trackingStatus = trackingStatuses[lead._id] ?? lead.tracking?.status ?? 'verification_pending'
                      const trackingStep = [
                        'verification_pending',
                        'verification_confirmed',
                        'loan_processing',
                        'loan_disbursed',
                        'commission_earned',
                      ].indexOf(trackingStatus) + 1
                      const trackingChoices = trackingStep >= 4 ? [trackingStatus] : editablePartnerTrackingStatuses
                      const withdrawn = Boolean(lead.tracking?.withdrawnAt)
                      return (
                      <tr key={lead._id}>
                        <td><strong>{lead.leadId}</strong><small>{lead.name}</small></td>
                        <td>{lead.phone}<small>{lead.email ?? 'No email provided'}</small></td>
                        <td>{lead.service}{lead.loanAmount ? <small>{formatCurrency(lead.loanAmount)}</small> : null}</td>
                        <td><StageBadge stage={lead.stage} /></td>
                        <td><StatusBadge status={lead.status} /></td>
                        <td>{formatRelative(lead.createdAt)}</td>
                        <td>
                          <div className="crm-partner-tracking">
                            {withdrawn && <Badge tone="gray">Withdrawn by partner</Badge>}
                            <strong>{partnerTrackingLabels[trackingStatus]}</strong>
                            <small>Step {trackingStep} of 5</small>
                            <select
                              className="crm-select"
                              aria-label={`Tracking status for ${lead.leadId}`}
                              value={trackingStatus}
                              disabled={withdrawn}
                              onChange={(event) => {
                                const selectedStatus = trackingChoices.find((status) => status === event.target.value)
                                if (selectedStatus) {
                                  setTrackingStatuses({ ...trackingStatuses, [lead._id]: selectedStatus })
                                }
                              }}
                            >
                              {trackingChoices.map((status) => <option key={status} value={status}>{partnerTrackingLabels[status]}</option>)}
                            </select>
                            <textarea
                              className="crm-textarea"
                              rows={2}
                              maxLength={1000}
                              aria-label={`Partner update for ${lead.leadId}`}
                              placeholder="Add a partner-visible update"
                              value={trackingRemarks[lead._id] ?? ''}
                              disabled={withdrawn}
                              onChange={(event) => setTrackingRemarks({ ...trackingRemarks, [lead._id]: event.target.value })}
                            />
                            <Button
                              size="sm"
                              variant="primary"
                              loading={savingAction === `tracking:${lead._id}`}
                              disabled={withdrawn || (trackingStatus === 'loan_disbursed' && (lead.status !== 'completed' || !commission))}
                              onClick={() => void updatePartnerLeadTracking(lead)}
                            >
                              {trackingStep >= 4 || trackingStatuses[lead._id] === lead.tracking?.status ? 'Send update' : 'Save status'}
                            </Button>
                            {lead.tracking?.updates.length ? (
                              <details className="crm-partner-tracking-history">
                                <summary>History ({lead.tracking.updates.length})</summary>
                                <ul>
                                  {[...lead.tracking.updates].reverse().map((update, index) => (
                                    <li key={`${update.createdAt}-${index}`}>
                                      <strong>{partnerTrackingLabels[update.status]}</strong>
                                      {update.remark && <span>{update.remark}</span>}
                                      <small>{formatRelative(update.createdAt)}</small>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          {(() => {
                            if (withdrawn) return <span className="crm-muted">Withdrawn by partner</span>
                            if (commission?.status === 'paid') return <span>{formatCurrency(commission.commissionAmount)} · Paid</span>
                            if (lead.status !== 'completed') return <span className="crm-muted">Available after completion</span>
                            return (
                              <div className="crm-commission-verify">
                                <Input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  aria-label={`Disbursed amount for ${lead.leadId}`}
                                  placeholder="Amount disbursed"
                                  value={disbursedAmounts[lead._id] ?? (commission ? String(commission.disbursedAmount) : '')}
                                  onChange={(event) => setDisbursedAmounts({ ...disbursedAmounts, [lead._id]: event.target.value })}
                                />
                                <Button size="sm" variant="primary" loading={savingAction === `verify:${lead._id}`} onClick={() => void verifyCommission(lead, commission)}>
                                  {commission ? 'Update 3%' : 'Verify 3%'}
                                </Button>
                              </div>
                            )
                          })()}
                        </td>
                        <td><Button size="sm" variant="ghost" onClick={() => navigate(`/admin/leads/${lead._id}`)}>Full lead details</Button></td>
                      </tr>
                    )})}
                  </tbody>
                </table>
              </div>
              <Pagination page={leads.data.page} totalPages={leads.data.totalPages} total={leads.data.total} limit={leads.data.limit} onPage={setPage} />
            </>
          )}
        </Card>
        <Card title="Email partner">
          <form className="crm-form-grid" onSubmit={(event) => void sendPartnerMessage(event)}>
            <Field label="Subject" required>
              <Input required maxLength={160} value={messageSubject} onChange={(event) => setMessageSubject(event.target.value)} />
            </Field>
            <Field label="Message" required>
              <textarea className="crm-textarea" required maxLength={4000} rows={5} value={partnerMessage} onChange={(event) => setPartnerMessage(event.target.value)} />
            </Field>
            <div className="crm-span-2">
              <Button type="submit" variant="primary" loading={savingAction === 'message'}>Send email</Button>
            </div>
          </form>
        </Card>
      </div>
    </Drawer>
  )
}

function EmployeeDrawer({ user, onClose, onSaved }: { user: User | null; onClose: () => void; onSaved: () => void }) {
  const { user: me, refreshMeta } = useSession()
  const toast = useToast()
  const confirm = useConfirm()
  const [form, setForm] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
    password: '',
    role: (user?.role ?? 'sales') as Role,
    dailyCallTarget: String(user?.dailyCallTarget ?? 40),
    acceptsLeads: user?.acceptsLeads ?? true,
    active: user?.active ?? true,
    customRole: user?.customRole ?? '',
    permissions: effectivePermissions(user?.permissions) as Partial<Record<PermissionKey, boolean>>,
  })
  const roles = useQuery('roles', () => api.get<{ items: CustomRole[] }>('/admin/roles'))
  const selectedRole = roles.data?.items.find((role) => role.id === form.customRole)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const isSelf = user?.id === me.id

  function validate() {
    const next: Record<string, string> = {}
    if (form.name.trim().length < 2) next.name = 'Enter the employee’s name'
    if (!user && !/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter a valid email'
    if (!user && (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))) next.password = 'At least 8 characters with letters and numbers'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!validate()) return
    setSaving(true)
    const body = {
      name: form.name.trim(),
      phone: form.phone,
      role: form.role,
      dailyCallTarget: Number(form.dailyCallTarget) || 0,
      acceptsLeads: form.acceptsLeads,
      customRole: form.role === 'super_admin' ? null : form.customRole || null,
      permissions: form.permissions,
      ...(user ? { active: form.active } : { email: form.email.trim(), password: form.password }),
    }
    try {
      if (user) await api.patch(`/admin/users/${user.id}`, body)
      else await api.post('/admin/users', body)
      toast.success(user ? 'Employee updated' : `${body.name} added. Share their email and password with them securely.`)
      await refreshMeta()
      onSaved()
      onClose()
    } catch (caught) {
      if (caught instanceof ApiError) setErrors(caught.fields)
      toast.error(caught)
    } finally {
      setSaving(false)
    }
  }

  async function resetPassword() {
    if (!user) return
    const password = await confirm({ title: `Reset password for ${user.name}`, message: 'They will be signed out of every device.', confirmLabel: 'Reset password', tone: 'danger', input: { label: 'New password', placeholder: 'At least 8 characters, letters and numbers', required: true } })
    if (password === false) return
    try {
      const result = await api.post<{ message: string }>(`/admin/users/${user.id}/reset-password`, { password })
      toast.success(result.message)
    } catch (caught) {
      toast.error(caught)
    }
  }

  return (
    <Drawer open onClose={onClose} title={user ? `Edit ${user.name}` : 'Add employee'} subtitle={user ? `${user.employeeCode} · joined ${formatDate(user.createdAt)}` : 'Employee ID is generated automatically'} footer={(
      <>
        {user && <Button variant="ghost" onClick={() => void resetPassword()}>Reset password</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form="crm-employee-form" loading={saving}>{user ? 'Save changes' : 'Create employee'}</Button>
      </>
    )}>
      <form id="crm-employee-form" className="crm-form-grid" onSubmit={submit} noValidate>
        <Field label="Full name" required error={errors.name}><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus /></Field>
        <Field label="Phone" error={errors.phone}><Input type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
        <Field label="Email (login)" required={!user} error={errors.email}><Input type="email" value={form.email} disabled={Boolean(user)} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="off" /></Field>
        {!user && <Field label="Temporary password" required error={errors.password}><Input type="text" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} autoComplete="new-password" /></Field>}
        <Field label="Role">
          <Select value={form.role} disabled={isSelf} onChange={(event) => setForm({ ...form, role: event.target.value as Role })}>
            <option value="sales">Sales</option>
            <option value="super_admin">Super Admin</option>
          </Select>
        </Field>
        <Field label="Daily call target"><Input type="number" min={0} max={1000} value={form.dailyCallTarget} onChange={(event) => setForm({ ...form, dailyCallTarget: event.target.value })} /></Field>
        <div className="crm-span-2 crm-toggle-list">
          <Toggle label="Receives new leads" description="Included in automatic round-robin assignment" checked={form.acceptsLeads} onChange={(value) => setForm({ ...form, acceptsLeads: value })} />
          {user && <Toggle label="Active" description={isSelf ? 'You cannot deactivate yourself' : 'Inactive employees cannot sign in'} checked={form.active} disabled={isSelf} onChange={(value) => setForm({ ...form, active: value })} />}
        </div>
        <div className="crm-span-2">
          <h3 className="crm-subheading">Access</h3>
          {form.role === 'super_admin' ? <p className="crm-muted">Super Admins can see and do everything.</p> : (
            <>
              <Field label="Access role" hint="Pick a role to give the same access as everyone in it, or set permissions one by one.">
                <Select value={form.customRole} onChange={(event) => setForm({ ...form, customRole: event.target.value })}>
                  <option value="">Individual permissions</option>
                  {(roles.data?.items ?? []).map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </Select>
              </Field>
              {form.customRole ? (
                selectedRole ? (
                  <div className="crm-role-preview">
                    <AccessSummary permissions={selectedRole.permissions} />
                    <Button size="sm" variant="ghost" onClick={() => navigate('/admin/roles')}>Change what “{selectedRole.name}” can do</Button>
                  </div>
                ) : <Skeleton rows={2} />
              ) : permissionGroups.map((group) => (
                <div key={group.title}>
                  <h4 className="crm-subheading">{group.title}</h4>
                  <div className="crm-toggle-list">
                    {group.keys.map((key) => (
                      <Toggle key={key} label={permissionLabels[key].label} description={permissionLabels[key].description} checked={Boolean(form.permissions[key])} onChange={(value) => setForm({ ...form, permissions: { ...form.permissions, [key]: value } })} />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </form>
    </Drawer>
  )
}
