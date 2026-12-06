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
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [accountTab, setAccountTab] = useState<'overview' | 'submit' | 'leads'>('overview')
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
      if (current.status === 'approved') {
        const result = await teamApi.leads()
        if (active) setLeads(result.items)
      }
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

  useEffect(() => {
    if (!member || member.status !== 'pending') return
    let active = true
    const timer = window.setInterval(() => {
      teamApi.session().then(async ({ member: current }) => {
        if (!active) return
        setMember(current)
        if (current.status === 'approved') {
          const result = await teamApi.leads()
          if (active) setLeads(result.items)
        }
      }).catch(() => {
        if (active) setSessionError('Could not refresh your approval status. Please reload the page.')
      })
    }, 15_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [member])

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (authMode === 'signup') {
      if (identity.name.trim().length < 2) {
        setError('Enter your full name.')
        return
      }
      if (!indianPhone.test(identity.phone)) {
        setError('Enter a valid 10-digit Indian mobile number.')
        return
      }
    }
    setBusy(true)
    try {
      const result = await teamApi.requestOtp({
        mode: authMode,
        email: identity.email.trim().toLowerCase(),
        ...(authMode === 'signup' ? { name: identity.name.trim(), phone: identity.phone } : {}),
      })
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
      setMessage(result.member.status === 'approved'
        ? authMode === 'signup' ? 'Account created. Your partner account is ready.' : 'Signed in successfully.'
        : authMode === 'signup' ? 'Account created. It is now waiting for admin approval.' : 'Signed in. Your account is waiting for admin approval.')
      if (result.member.status === 'approved') await loadLeads()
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
      setAccountTab('leads')
      setLead({ name: '', phone: '', email: '', loanType: 'Home Loan', loanAmount: '', city: '', notes: '' })
      setFiles([])
      await loadLeads()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit this lead.')
    } finally {
      setBusy(false)
    }
  }

  const completedLeadCount = leads.filter((item) => ['converted', 'completed'].includes(item.status)).length
  const inProgressLeadCount = leads.filter((item) => item.stage !== 'new' && !['converted', 'completed', 'lost'].includes(item.status)).length
  const pipelineItems = [
    { label: 'New', count: leads.filter((item) => item.stage === 'new').length },
    { label: 'In progress', count: leads.filter((item) => item.stage !== 'new' && !['converted', 'completed', 'lost'].includes(item.status)).length },
    { label: 'Completed', count: completedLeadCount },
    { label: 'Not proceeding', count: leads.filter((item) => item.status === 'lost').length },
  ]
  const pipelineMax = Math.max(1, ...pipelineItems.map((item) => item.count))

  return (
    <section className={`team-page${member ? ' team-page-account' : ' team-page-auth'}`} aria-labelledby="team-page-title">
      <div className="team-panel">
        {!member && (
          <header className="team-panel-header">
            <div className="team-heading-row">
              <div>
                <h1 id="team-page-title">Partner portal</h1>
                <p>Sign in or create your partner account.</p>
              </div>
            </div>
          </header>
        )}

        {sessionError && !member && <p className="team-alert team-alert-error team-session-error" role="alert">{sessionError}</p>}

        {loadingSession ? (
          <div className="team-panel-body team-loading" role="status">Loading your workspace…</div>
        ) : member ? (member.status === 'approved' ? (
          <div className="team-account-layout">
            <aside className="team-account-sidebar" aria-label="Partner account">
              <div className="team-account-brand">
                <strong>Dhanvia</strong>
                <span>PARTNER WORKSPACE</span>
              </div>
              <span className="team-sidebar-section-label">WORKSPACE</span>
              <nav className="team-account-nav" aria-label="Partner dashboard">
                <button type="button" className={accountTab === 'overview' ? 'is-active' : ''} aria-current={accountTab === 'overview' ? 'page' : undefined} onClick={() => setAccountTab('overview')}>Overview</button>
                <button type="button" className={accountTab === 'submit' ? 'is-active' : ''} aria-current={accountTab === 'submit' ? 'page' : undefined} onClick={() => setAccountTab('submit')}>Submit a lead</button>
                <button type="button" className={accountTab === 'leads' ? 'is-active' : ''} aria-current={accountTab === 'leads' ? 'page' : undefined} onClick={() => setAccountTab('leads')}>My leads <small>{leads.length}</small></button>
              </nav>
              <div className="team-profile-card">
                <span className="team-profile-label">ACCOUNT</span>
                <strong>{member.name}</strong>
                <span className="team-profile-status"><i /> Approved account</span>
                <div className="team-profile-details">
                  <span>Email</span><strong>{member.email}</strong>
                  <span>Mobile</span><strong>+91 {identity.phone}</strong>
                </div>
              </div>
              <button type="button" className="team-account-logout" onClick={() => void signOut()} disabled={busy}>Sign out</button>
            </aside>

            <div className="team-account-main">
              <div className="team-account-heading">
                <div>
                  <span className="team-eyebrow">PARTNER WORKSPACE</span>
                  <h2 id="team-page-title">{accountTab === 'overview' ? 'Dashboard' : accountTab === 'submit' ? 'Submit a lead' : 'My leads'}</h2>
                  <p>{accountTab === 'overview' ? 'A clear view of your customer referrals and their progress.' : accountTab === 'submit' ? 'Share a customer referral with the Dhanvia team.' : 'Review the latest stage and status of your referrals.'}</p>
                </div>
                {accountTab !== 'submit' && <button type="button" className="team-submit team-dashboard-primary" onClick={() => setAccountTab('submit')}>Submit a lead</button>}
              </div>
              {sessionError && <p className="team-alert team-alert-error team-dashboard-message" role="alert">{sessionError}</p>}
              {message && <p className="team-alert team-alert-success team-dashboard-message" role="status">{message}</p>}
              {error && accountTab !== 'submit' && <p className="team-alert team-alert-error team-dashboard-message" role="alert">{error}</p>}

              {accountTab === 'overview' && (
                <section className="team-dashboard-overview">
                  <div className="team-dashboard-stats">
                    <div><span>Total referrals</span><strong>{leads.length}</strong><small>Leads shared with Dhanvia</small></div>
                    <div><span>In progress</span><strong>{inProgressLeadCount}</strong><small>Being followed up</small></div>
                    <div><span>Completed</span><strong>{completedLeadCount}</strong><small>Successfully completed</small></div>
                  </div>
                  <div className="team-dashboard-lower">
                    <section className="team-dashboard-card team-recent-leads">
                      <div className="team-dashboard-card-header"><div><h3>Recent referrals</h3><p>Your latest submitted customer leads</p></div><button type="button" onClick={() => setAccountTab('leads')}>View all</button></div>
                      {leads.length === 0 ? <p className="team-empty">No referrals yet. Submit a lead to see its progress here.</p> : <TeamLeadTable leads={leads.slice(0, 5)} />}
                    </section>
                    <section className="team-dashboard-card team-pipeline-card">
                      <div className="team-dashboard-card-header"><div><h3>Referral pipeline</h3><p>Current status of your leads</p></div></div>
                      <div className="team-pipeline-list">
                        {pipelineItems.map((item) => (
                          <div className="team-pipeline-item" key={item.label}>
                            <div><span>{item.label}</span><strong>{item.count}</strong></div>
                            <div className="team-pipeline-track"><i style={{ width: `${(item.count / pipelineMax) * 100}%` }} /></div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                </section>
              )}

              <section className="team-dashboard-card" hidden={accountTab !== 'submit'}>
                <div className="team-dashboard-card-header"><div><h3>Customer details</h3><p>Enter the customer’s loan requirement and any supporting documents.</p></div></div>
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
                <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Submit lead'}</button>
              </div>
            </form>
              </section>

              <section className="team-dashboard-card" hidden={accountTab !== 'leads'}>
                <div className="team-dashboard-card-header"><div><h3>Your referrals</h3><p>Follow the latest stage and status for each lead you submitted.</p></div><span className="team-lead-total">{leads.length} total</span></div>
                {loadingLeads ? <div className="team-list-loading">Loading your leads…</div> : leads.length === 0 ? (
                  <p className="team-empty">No referrals yet. Share a new lead to see it here.</p>
                ) : <TeamLeadTable leads={leads} />}
              </section>
            </div>
          </div>
        ) : (
          <div className="team-account-layout">
            <aside className="team-account-sidebar" aria-label="Partner profile">
              <div className="team-account-brand">
                <strong>Dhanvia</strong>
                <span>PARTNER WORKSPACE</span>
              </div>
              <div className="team-profile-card">
                <span className="team-profile-label">ACCOUNT</span>
                <strong>{member.name}</strong>
                <span className={`team-profile-status ${member.status === 'rejected' ? 'is-rejected' : 'is-pending'}`}><i /> {member.status === 'rejected' ? 'Not approved' : 'Approval pending'}</span>
                <div className="team-profile-details">
                  <span>Email</span><strong>{member.email}</strong>
                  <span>Mobile</span><strong>+91 {identity.phone}</strong>
                </div>
              </div>
              <button type="button" className="team-account-logout" onClick={() => void signOut()} disabled={busy}>Sign out</button>
            </aside>
            <div className="team-account-main">
              <div className="team-account-heading">
                <div><span className="team-eyebrow">PARTNER WORKSPACE</span><h2 id="team-page-title">Account status</h2><p>Your partner account review and approval status.</p></div>
                <span className={`team-profile-status ${member.status === 'rejected' ? 'is-rejected' : 'is-pending'}`}><i /> {member.status === 'rejected' ? 'Not approved' : 'Pending review'}</span>
              </div>
              {sessionError && <p className="team-alert team-alert-error team-dashboard-message" role="alert">{sessionError}</p>}
              <section className="team-dashboard-card team-approval-card">
                <span className="team-eyebrow">APPLICATION STATUS</span>
                <h3>{member.status === 'rejected' ? 'We could not approve this account' : 'Your application is under review'}</h3>
                <p>{member.status === 'rejected'
                  ? 'This account was not approved by the Dhanvia admin team. Please contact us if you need help.'
                  : 'Your email is verified and your profile has been sent to the Dhanvia admin team. You can submit and track referrals as soon as your account is approved.'}</p>
                {member.status === 'pending' && <span className="team-approval-refresh">We’ll update this page automatically when a decision is made.</span>}
              </section>
            </div>
          </div>
        )) : (
          <div className="team-auth-layout">
            <div className="team-auth-card">
              <div className="team-section-heading">
              <div>
                <h2>{otpRequested ? 'Verify your email' : authMode === 'login' ? 'Sign in to your account' : 'Create a partner account'}</h2>
                <p>{otpRequested
                  ? `Enter the 6-digit code sent to ${identity.email}.`
                  : authMode === 'login'
                    ? 'Enter the Gmail address linked to your existing partner account. We’ll email you a one-time sign-in code.'
                    : 'New to Dhanvia? Register with your name, Gmail and mobile number. You can submit referrals after admin approval.'}</p>
              </div>
            </div>
            {otpRequested ? (
              <form className="team-login-form" onSubmit={(event) => void verifyCode(event)}>
                <label className="team-field team-field-wide"><span className="team-field-label">6-digit verification code</span>
                  <input autoFocus required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter code" />
                </label>
                {error && <p className="team-alert team-alert-error team-field-wide" role="alert">{error}</p>}
                <div className="team-form-actions team-field-wide">
                  <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Verifying…' : authMode === 'signup' ? 'Verify & create account' : 'Verify & sign in'}</button>
                  <button className="team-end-task" type="button" onClick={endTask} disabled={busy}>Start over</button>
                </div>
              </form>
            ) : (
              <>
                <div className="team-auth-switch" role="group" aria-label="Partner account options">
                  <button type="button" className={authMode === 'login' ? 'is-selected' : ''} aria-pressed={authMode === 'login'} onClick={() => { setAuthMode('login'); setError(''); setMessage('') }}>Sign in</button>
                  <button type="button" className={authMode === 'signup' ? 'is-selected' : ''} aria-pressed={authMode === 'signup'} onClick={() => { setAuthMode('signup'); setError(''); setMessage('') }}>Create account</button>
                </div>
                <form className="team-login-form" onSubmit={(event) => void sendCode(event)}>
                {authMode === 'signup' && (
                  <label className="team-field"><span className="team-field-label">Full name</span>
                    <input required minLength={2} maxLength={120} autoComplete="name" value={identity.name} onChange={(event) => setIdentity({ ...identity, name: event.target.value })} placeholder="Your name" />
                  </label>
                )}
                <label className="team-field"><span className="team-field-label">Gmail address</span>
                  <input required type="email" autoComplete="email" value={identity.email} onChange={(event) => setIdentity({ ...identity, email: event.target.value })} placeholder="you@gmail.com" />
                </label>
                {authMode === 'signup' && (
                  <label className="team-field"><span className="team-field-label">Mobile number</span>
                    <div className="team-phone-input"><span>+91</span><input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel-national" value={identity.phone} onChange={(event) => setIdentity({ ...identity, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit number" /></div>
                  </label>
                )}
                {error && <p className="team-alert team-alert-error team-field-wide" role="alert">{error}</p>}
                {message && <p className="team-alert team-alert-success team-field-wide" role="status">{message}</p>}
                <p className="team-form-note team-field-wide">{authMode === 'signup' ? 'After email verification, your account will be sent to Dhanvia admins for approval.' : 'We’ll email a one-time 6-digit code to your Gmail. No password needed.'}</p>
                <div className="team-form-actions team-field-wide">
                  <button className="team-submit" type="submit" disabled={busy}>{busy ? 'Sending…' : authMode === 'signup' ? 'Create account with OTP' : 'Send sign-in code'}</button>
                </div>
                </form>
              </>
            )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function TeamLeadTable({ leads }: { leads: TeamLead[] }) {
  return (
    <div className="team-table-wrap">
      <table className="team-lead-table">
        <thead>
          <tr><th>Customer</th><th>Loan type</th><th>Stage</th><th>Status</th><th>Submitted</th><th>Files</th></tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead._id}>
              <td><strong>{lead.name}</strong><small>{lead.leadId}</small></td>
              <td>{lead.service}</td>
              <td>{stageLabel(lead.stage)}</td>
              <td><span className={`team-stage-pill team-stage-${lead.status}`}>{stageLabel(lead.status)}</span></td>
              <td>{formatDate(lead.createdAt)}</td>
              <td>{lead.documentCount || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
