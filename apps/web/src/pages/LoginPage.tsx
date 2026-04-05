import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useVlms } from '../context/VlmsContext'

type LocationState = {
  from?: {
    pathname?: string
  }
}

export function LoginPage() {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('vlms-admin')
  const [mfaCode, setMfaCode] = useState('')
  const [statusText, setStatusText] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { authLoading, isAuthenticated, login } = useVlms()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LocationState | null
  const from = state?.from?.pathname || '/admin'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setStatusText('')

    try {
      await login({ username, password, mfaCode: mfaCode.trim() || undefined })
      navigate(from, { replace: true })
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : 'Sign in failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!authLoading && isAuthenticated) {
    return <Navigate to={from} replace />
  }

  return (
    <main className="page-shell">
      <section className="content-section auth-page">
        <div className="auth-panel">
          <p className="eyebrow">Protected access</p>
          <h1>Sign in to manage uploads and moderation.</h1>
          <p className="section-text">
            Admin and upload routes are now gated behind a simple session-backed login.
          </p>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              <span>Username</span>
              <input value={username} onChange={(event) => setUsername(event.target.value)} />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label>
              <span>MFA code</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Optional unless MFA is enabled"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
              />
            </label>

            <button className="primary-action button-reset auth-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
            {statusText ? <p className="status-copy">{statusText}</p> : null}
          </form>
        </div>
      </section>
    </main>
  )
}