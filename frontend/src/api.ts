const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  readonly fields: Record<string, string>
  readonly status?: number

  constructor(message: string, fields: Record<string, string> = {}, status?: number) {
    super(message)
    this.fields = fields
    this.status = status
  }
}

export const HONEYPOT_FIELD = 'website'

const RETRYABLE_STATUSES = new Set([502, 503])
const RETRY_DELAY_MS = 1500

async function send(path: string, body: unknown): Promise<Response> {
  return fetch(`${apiBaseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// One retry covers a deploy/restart window; the API merges a repeated enquiry into the existing lead.
async function postJson<T>(path: string, body: unknown): Promise<T> {
  let response: Response | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    try {
      response = await send(path, body)
      if (!RETRYABLE_STATUSES.has(response.status)) break
    } catch {
      response = null
    }
  }
  if (!response) throw new ApiError('Unable to reach the server. Please check your connection and try again.')

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const fields: Record<string, string> = data.fields ?? {}
    const firstFieldError = Object.values(fields)[0]
    throw new ApiError(firstFieldError ?? data.error ?? 'Something went wrong. Please try again.', fields)
  }
  return data as T
}

export type LeadSource = 'home-offer' | 'service-detail-hero' | 'service-detail' | 'other'

export interface LeadInput {
  name: string
  phone: string
  email?: string
  service: string
  callingCode?: string
  source?: LeadSource
  pagePath?: string
  website?: string
}

export interface SupportRequestInput {
  name: string
  email: string
  phone: string
  message: string
  salesConsultation: boolean
  website?: string
}

export function submitLead(input: LeadInput) {
  return postJson<{ id: string; message: string }>('/api/leads', {
    ...input,
    pagePath: input.pagePath ?? window.location.pathname,
  })
}

export function submitSupportRequest(input: SupportRequestInput) {
  return postJson<{ id: string; ticketNumber: string; message: string }>('/api/support-requests', input)
}

export interface TeamMember {
  name: string
  email: string
  phone: string
  state: string
  district: string
  status: 'pending' | 'approved' | 'rejected'
  profileComplete: boolean
  profilePhotoUploaded: boolean
  aadhaarNumberSaved: boolean
  aadhaarDocumentMode: 'pdf' | 'front_back' | null
  aadhaarPdfUploaded: boolean
  aadhaarFrontUploaded: boolean
  aadhaarBackUploaded: boolean
  profileReminderEmailSent?: boolean
}

export type TeamLeadTrackingStatus =
  | 'verification_pending'
  | 'verification_confirmed'
  | 'loan_processing'
  | 'loan_disbursed'
  | 'commission_earned'

export interface TeamLeadTrackingUpdate {
  status: TeamLeadTrackingStatus
  remark: string
  createdAt: string
}

export interface TeamLeadTracking {
  status: TeamLeadTrackingStatus
  updates: TeamLeadTrackingUpdate[]
  withdrawnAt?: string | null
}

export interface TeamLead {
  _id: string
  leadId: string
  name: string
  phone: string
  email?: string
  service: string
  stage: string
  status: string
  createdAt: string
  documentCount: number
  loanAmount?: number
  loanDetails?: Record<string, string>
  city?: string
  notes?: string
  tracking?: TeamLeadTracking
  documents?: Array<{
    id: string
    name: string
    key?: string
    filename?: string
    contentType?: string
    size?: number
  }>
}

export interface TeamPartnerNotification {
  id: string
  kind: 'lead_update' | 'profile_reminder'
  lead: { leadId: string; name: string } | null
  status: TeamLeadTrackingStatus | null
  title: string
  message: string
  readAt: string | null
  createdAt: string
}

export interface TeamPartnerNotificationPage {
  items: TeamPartnerNotification[]
  total: number
  page: number
  limit: number
  totalPages: number
  unreadCount: number
}

export interface TeamTrainingItem {
  id: string
  title: string
  description: string
  kind: 'video' | 'pdf' | 'guide'
  videoId: string | null
  body: string
  steps: string[]
  file: { filename: string; size: number } | null
  sortOrder: number
  createdAt: string
}

export interface TeamLeadInput {
  name: string
  phone: string
  email: string
  loanType: string
  loanAmount: string
  city: string
  notes: string
  loanDetails: Record<string, string>
}

export interface TeamCommission {
  id: string
  lead: { leadId: string; name: string; service: string } | null
  disbursedAmount: number
  commissionRate: number
  commissionAmount: number
  status: 'pending_approval' | 'awaiting_bank_details' | 'ready_for_payout' | 'rejected' | 'paid'
  verifiedAt: string
  approvedAt?: string | null
  rejectedAt?: string | null
  rejectionReason?: string | null
  paidAt?: string | null
  paymentReference?: string | null
}

export interface TeamEarnings {
  summary: { totalEarned: number; pending: number; approved: number; totalPaid: number }
  payoutDetails: { saved: boolean; updatedAt?: string | null }
  commissions: TeamCommission[]
}

export interface TeamPayoutDetailsInput {
  beneficiaryName: string
  accountNumber: string
  bankName: string
  ifsc: string
  accountType: 'savings' | 'current'
  branch: string
  upiId: string
}

async function teamRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isForm = body instanceof FormData
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/api/team${path}`, {
      method,
      credentials: 'include',
      headers: {
        'X-Requested-With': 'dhanvia-team',
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Unable to reach the team sign-in service. Check the API server and try again.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const fields: Record<string, string> = data.fields ?? {}
    const fallback = response.status >= 500
      ? 'The team sign-in service is temporarily unavailable. Please try again shortly.'
      : 'Something went wrong. Please try again.'
    throw new ApiError(Object.values(fields)[0] ?? data.error ?? fallback, fields, response.status)
  }
  return data as T
}

export const teamApi = {
  authenticateGoogle: (input: { mode: 'signup' | 'login'; idToken: string; email: string; name?: string; phone?: string }) =>
    teamRequest<{ member: TeamMember }>('/google-auth', 'POST', input),
  session: () => teamRequest<{ member: TeamMember }>('/session'),
  training: () => teamRequest<{ items: TeamTrainingItem[] }>('/training'),
  trainingFileUrl: (id: string) => `${apiBaseUrl}/api/team/training/${encodeURIComponent(id)}/file`,
  trainingGuidePdfUrl: (id: string) => `${apiBaseUrl}/api/team/training/${encodeURIComponent(id)}/pdf`,
  saveProfile: (form: FormData) => teamRequest<{ member: TeamMember; message: string }>('/profile', 'PUT', form),
  profileFileUrl: (kind: 'photo' | 'aadhaar-pdf' | 'aadhaar-front' | 'aadhaar-back') =>
    `${apiBaseUrl}/api/team/profile/files/${encodeURIComponent(kind)}`,
  logout: () => teamRequest<void>('/logout', 'POST', {}),
  leads: () => teamRequest<{ items: TeamLead[] }>('/leads'),
  documentFileUrl: (leadId: string, documentId: string) =>
    `${apiBaseUrl}/api/team/leads/${encodeURIComponent(leadId)}/documents/${encodeURIComponent(documentId)}/file`,
  notifications: (page = 1, limit = 20) =>
    teamRequest<TeamPartnerNotificationPage>(`/notifications?page=${page}&limit=${limit}`),
  markNotificationRead: (id: string) =>
    teamRequest<void>(`/notifications/${encodeURIComponent(id)}/read`, 'POST', {}),
  earnings: () => teamRequest<TeamEarnings>('/earnings'),
  savePayoutDetails: (input: TeamPayoutDetailsInput) => teamRequest<{ message: string }>('/payout-details', 'PUT', input),
  createLead: (form: FormData) => teamRequest<{
    lead: { id: string; leadId: string; name: string; service: string }
    message: string
  }>('/leads', 'POST', form),
  updateLead: (id: string, form: FormData) => teamRequest<{
    lead: TeamLead
    message: string
  }>(`/leads/${encodeURIComponent(id)}`, 'PATCH', form),
  withdrawLead: (id: string) => teamRequest<{ message: string }>(`/leads/${encodeURIComponent(id)}/withdraw`, 'POST', {}),
}

export interface SocialLinks {
  instagram: string
  facebook: string
  youtube: string
  linkedin: string
  twitter: string
}

export async function fetchSocialLinks(): Promise<SocialLinks> {
  const response = await fetch(`${apiBaseUrl}/api/social-links`)
  if (!response.ok) throw new ApiError('Could not load social links.')
  return response.json() as Promise<SocialLinks>
}

export function formText(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name)
  return typeof value === 'string' ? value.trim() : ''
}
