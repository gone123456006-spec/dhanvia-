import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ApiError, teamApi, type TeamLead, type TeamMember } from '../api'

const indianPhone = /^[6-9]\d{9}$/
const maxFileSize = 10 * 1024 * 1024

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value))
}

function stageLabel(stage: string) {
  return stage.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function TeamPortalPage() {
  const [member, setMember] = useState<TeamMember | null>(null)
  const [leads, setLeads] = useState<TeamLead[]>([])
  const [loadingSession, setLoadingSession] = useState(true)
  const [loadingLeads, setLoadingLeads] = useState(false)
  const [sessionError, setSessionError] = useState('')
  const [identity, setIdentity] = useState({ name: '', email: '', phone: '' })
  const [otpRequested, setOtpRequested] = useState(false)
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [lead, setLead] = useState({
    name: '',
    phone: '',
    email: '',
    loanType: 'Home Loan',
    loanAmount: '',
    city: '',
    notes: '',
  })
  const [files, setFiles] = useState<File[]>([])

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true)
    try {
      const result = await teamApi.leads()
      setLeads(result.items)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setMember(null)
        setLeads([])
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not load your leads.')
      }
    } finally {
      setLoadingLeads(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    teamApi.session().then(async ({ member: current }) => {
      if (!active) return
      setMember(current)
      setIdentity({ name: current.name, email: current.email, phone: current.phone.replace(/^\+91/, '') })
      const result = await teamApi.leads()
      if (active) setLeads(result.items)
    }).catch((caught: unknown) => {
      if (!active) return
      if (!(caught instanceof ApiError) || caught.status !== 401) {
        setSessionError(caught instanceof Error ? caught.message : 'Unable to check your sign-in.')
      }
    }).finally(() => {
      if (active) setLoadingSession(false)
    })
    return () => { active = false }
  }, [])

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (identity.name.trim().length < 2) {
      setError('Enter your full name.')
      return
    }
    if (!indianPhone.test(identity.phone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }
    setBusy(true)
    try {
      const result = await teamApi.requestOtp({ ...identity, name: identity.name.trim(), email: identity.email.trim().toLowerCase() })
      setOtpRequested(true)
      setMessage(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send your sign-in code.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const result = await teamApi.verifyOtp({ email: identity.email.trim().toLowerCase(), code: otp })
      setMember(result.member)
      setIdentity({ name: result.member.name, email: result.member.email, phone: result.member.phone.replace(/^\+91/, '') })
      setOtpRequested(false)
      setOtp('')
      setMessage('Email verified. Your partner account is ready.')
      await loadLeads()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not verify that code.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    try {
      await teamApi.logout()
      setMember(null)
      setLeads([])
      setMessage('')
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out.')
    } finally {
      setBusy(false)
    }
  }

  function endTask() {
    setError('')
    setMessage('')
    setOtp('')
    setOtpRequested(false)
    setFiles([])
    setLead({ name: '', phone: '', email: '', loanType: 'Home Loan', loanAmount: '', city: '', notes: '' })
    if (!member) setIdentity({ name: '', email: '', phone: '' })
  }

  async function submitLead(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!indianPhone.test(lead.phone)) {
      setError('Enter a valid 10-digit Indian mobile number for the lead.')
      return
    }
    if (files.some((file) => file.size > maxFileSize)) {
      setError('Each document must be smaller than 10 MB.')
      return
    }

    const form = new FormData()
    Object.entries(lead).forEach(([key, value]) => form.append(key, value.trim()))
    files.forEach((file) => form.append('documents', file))
    setBusy(true)
    try {
      const result = await teamApi.createLead(form)
      setMessage(`${result.message} Reference: ${result.lead.leadId}`)
      setLead({ name: '', phone: '', email: '', loanType: 'Home Loan', loanAmount: '', city: '', notes: '' })
      setFiles([])
      await loadLeads()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit this lead.')
    } finally {
      setBusy(false)
    }
  }

  const activeStep = member ? (message.includes('Reference:') ? 4 : files.length ? 3 : 2) : otpRequested ? 1 : 0
  const progressSteps = ['Join', 'Data Input', 'Overview', 'Confirm', 'Complete']

  return (
    <section className="team-page" aria-labelledby="team-page-title">
      <div className="team-panel">
        <header className="team-panel-header">
          <div className="team-heading-row">
            <div>
              <span className="team-eyebrow">DHANVIA PARTNER PORTAL</span>
              <h1 id="team-page-title">Task Progress</h1>
              <p>Join Dhanvia and share customer loan referrals.</p>
            </div>
            {member && <button type="button" className="team-signout" onClick={() => void signOut()} disabled={busy}>Sign out</button>}
          </div>
          <ol className="team-progress" aria-label="Join and referral steps">
            {progressSteps.map((step, index) => (
              <li key={step} className={index < activeStep ? 'is-done' : index === activeStep ? 'is-current' : ''} aria-current={index === activeStep ? 'step' : undefined}>
                <span className="team-progress-marker">{index < activeStep ? '✓' : index + 1}</span>
                <span className="team-progress-label">{step}</span>
              </li>
            ))}
          </ol>
        </header>

        {sessionError && <p className="team-alert team-alert-error team-session-error" role="alert">{sessionError}</p>}

        {loadingSession ? (
          <div className="team-panel-body team-loading" role="status">Loading your workspace…</div>
        ) : member ? (
          <div className="team-panel-body">
            <TeamTaskDetails />
            <div className="team-section-heading">
              <div><h2>Data Input</h2><p>Enter the customer’s loan details and attach supporting documents.</p></div>
              <span className="team-member-contact">{member.email} · +91 {identity.phone}</span>
            </div>
            <form className="team-lead-form" onSubmit={(event) => void submitLead(event)}>
              <label className="team-field"><span className="team-field-label">Customer name</span>
                <input required minLength={2} maxLength={120} value={lead.name} onChange={(event) => setLead({ ...lead, name: event.target.value })} placeholder="Full name" autoComplete="name" />
              </label>
              <label className="team-field"><span className="team-field-label">Mobile number</span>
                <div className="team-phone-input"><span>+91</span><input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={lead.phone} onChange={(event) => setLead({ ...lead, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit number" autoComplete="tel-national" /></div>
              </label>
              <label className="team-field"><span className="team-field-label">Email <span className="team-optional">OPTIONAL</span></span>
                <input type="email" maxLength={254} value={lead.email} onChange={(event) => setLead({ ...lead, email: event.target.value })} placeholder="customer@email.com" autoComplete="email" />
              </label>
              <label className="team-field"><span className="team-field-label">Loan requirement</span>
                <select value={lead.loanType} onChange={(event) => setLead({ ...lead, loanType: event.target.value })}>
                  <option>Home Loan</option>
                  <option>Personal Loan</option>
                </select>
              </label>
              <label className="team-field"><span className="team-field-label">Loan amount <span className="team-optional">OPTIONAL</span></span>
                <div className="team-money-input"><span>₹</span><input type="number" min="0" max="1000000000" value={lead.loanAmount} onChange={(event) => setLead({ ...lead, loanAmount: event.target.value })} placeholder="e.g. 25,00,000" /></div>
              </label>
              <label className="team-field"><span className="team-field-label">City <span className="team-optional">OPTIONAL</span></span>
                <input maxLength={80} value={lead.city} onChange={(event) => setLead({ ...lead, city: event.target.value })} placeholder="Customer's city" />
              </label>
              <label className="team-field team-field-wide"><span className="team-field-label">Note for our team <span className="team-optional">OPTIONAL</span></span>
                <textarea rows={3} maxLength={2000} value={lead.notes} onChange={(event) => setLead({ ...lead, notes: event.target.value })} placeholder="Anything helpful about this customer's requirement…" />
              </label>
              <label className="team-upload team-field-wide">
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 8))} />
                <span className="team-upload-icon" aria-hidden="true">＋</span>
                <span><strong>Add supporting documents</strong><small>PDF, image, Word or Excel · up to 8 files, 10 MB each</small></span>
              </label>
              {files.length > 0 && (
                <ul className="team-file-list team-field-wide">
                  {files.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, fileIndex) => fileIndex !== index))}>×</button></li>)}
                </ul>
              )}
              {error && <p className="team-alert team-alert-error team-field-wide" role="alert">{error}</p>}
              {message && <p className="team-alert team-alert-success team-field-wide" role="status">{message}</p>}
              <p className="team-form-note team-field-wide">Customer details are shared securely with the Dhanvia team.</p>
              <div className="team-form-actions team-field-wide">
                <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Next Step'} <span aria-hidden="true">→</span></button>
                <button className="team-end-task" type="button" onClick={endTask} disabled={busy}>End Task</button>
              </div>
            </form>

            <section className="team-referrals" aria-labelledby="team-referrals-title">
              <div className="team-section-heading">
                <div><h2 id="team-referrals-title">Your submitted leads</h2><p>Check the latest update on your referrals.</p></div>
                <span className="team-lead-total">{leads.length}</span>
              </div>
              {loadingLeads ? <div className="team-list-loading">Loading your leads…</div> : leads.length === 0 ? (
                <p className="team-empty">No referrals yet. Your submitted leads will appear here.</p>
              ) : (
                <ul className="team-lead-list">
                  {leads.map((item) => <TeamLeadRow key={item._id} lead={item} />)}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="team-panel-body">
            <TeamTaskDetails />
            <div className="team-section-heading">
              <div>
                <h2>{otpRequested ? 'Confirm' : 'Join'}</h2>
                <p>{otpRequested ? `Enter the 6-digit code sent to ${identity.email} to verify your email and create your partner account.` : 'Submit your Gmail address to receive a verification code. Your partner account is created after you verify it.'}</p>
              </div>
            </div>
            {otpRequested ? (
              <form className="team-login-form" onSubmit={(event) => void verifyCode(event)}>
                <label className="team-field team-field-wide"><span className="team-field-label">6-digit verification code</span>
                  <input autoFocus required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter code" />
                </label>
                {error && <p className="team-alert team-alert-error team-field-wide" role="alert">{error}</p>}
                <div className="team-form-actions team-field-wide">
                  <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify & create account'} <span aria-hidden="true">→</span></button>
                  <button className="team-end-task" type="button" onClick={endTask} disabled={busy}>End Task</button>
                </div>
              </form>
            ) : (
              <form className="team-login-form" onSubmit={(event) => void sendCode(event)}>
                <label className="team-field"><span className="team-field-label">Full name</span>
                  <input required minLength={2} maxLength={120} autoComplete="name" value={identity.name} onChange={(event) => setIdentity({ ...identity, name: event.target.value })} placeholder="Your name" />
                </label>
                <label className="team-field"><span className="team-field-label">Gmail address</span>
                  <input required type="email" autoComplete="email" value={identity.email} onChange={(event) => setIdentity({ ...identity, email: event.target.value })} placeholder="you@gmail.com" />
                </label>
                <label className="team-field"><span className="team-field-label">Mobile number</span>
                  <div className="team-phone-input"><span>+91</span><input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel-national" value={identity.phone} onChange={(event) => setIdentity({ ...identity, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit number" /></div>
                </label>
                {error && <p className="team-alert team-alert-error team-field-wide" role="alert">{error}</p>}
                {message && <p className="team-alert team-alert-success team-field-wide" role="status">{message}</p>}
                <p className="team-form-note team-field-wide">We’ll email a 6-digit code to your Gmail. No password needed.</p>
                <div className="team-form-actions team-field-wide">
                  <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send verification code'} <span aria-hidden="true">→</span></button>
                  <button className="team-end-task" type="button" onClick={endTask} disabled={busy}>End Task</button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function TeamTaskDetails() {
  return (
    <section className="team-task-details" aria-labelledby="team-task-details-title">
      <h2 id="team-task-details-title">Task Details</h2>
      <p className="team-task-intro">Complete each step to join the team and share home loan or personal loan referrals.</p>
      <div className="team-detail-list">
        <div className="team-detail-row">
          <span className="team-detail-icon team-detail-icon-orange" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M14.4 4.2c2.1-.9 4.3-.9 5.4-.8.1 1.1.1 3.3-.8 5.4-.8 1.8-3.1 4.5-6.1 6.2l-4.7-4.7c1.7-3 4.4-5.3 6.2-6.1Z" />
              <path d="m8.2 10.1-3.5.5-1.6 2.8 5.2.4m5.2 2.4-.5 3.5-2.8 1.6-.4-5.2" />
              <circle cx="15.3" cy="8" r="1.5" />
              <path d="M6.5 16.3c-.9.4-1.7 1.5-1.8 2.9 1.4-.1 2.5-.9 2.9-1.8" />
            </svg>
          </span>
          <div>
            <h3>Detail Headline One</h3>
            <p>Join with your name, Gmail address and mobile number. We’ll send a one-time email code.</p>
          </div>
        </div>
        <div className="team-detail-row">
          <span className="team-detail-icon team-detail-icon-coral" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M8 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
              <path d="M4 8v11a2 2 0 0 0 2 2h9M10 9h5m-5 4h5m-5 4h3" />
            </svg>
          </span>
          <div>
            <h3>Detail Headline Two</h3>
            <p>Add a home or personal loan lead, attach documents and follow its progress.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function TeamLeadRow({ lead }: { lead: TeamLead }) {
  return (
    <li className="team-lead-row">
      <span className={`team-lead-icon team-stage-icon-${lead.stage}`} aria-hidden="true">{lead.stage === 'documents' ? '▤' : lead.stage === 'processing' ? '↗' : '✓'}</span>
      <div className="team-lead-info"><strong>{lead.name}</strong><span>{lead.leadId} · {lead.service}</span><small>{formatDate(lead.createdAt)}{lead.documentCount ? ` · ${lead.documentCount} document${lead.documentCount === 1 ? '' : 's'}` : ''}</small></div>
      <span className={`team-stage-pill team-stage-${lead.stage}`}>{stageLabel(lead.stage)}</span>
    </li>
  )
}
