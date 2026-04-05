import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useVlms } from '../context/VlmsContext'

const navigation = [
  { to: '/', label: 'Home' },
  { to: '/upload', label: 'Upload' },
  { to: '/player', label: 'Player' },
  { to: '/admin', label: 'Admin' },
]

export function AppShell() {
  const { notifications, dismissNotification, currentUser, isAuthenticated, logout } = useVlms()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-block">
          <span className="brand-mark">VL</span>
          <div>
            <p className="brand-name">Video Library Management</p>
            <p className="brand-tag">Frontend prototype workspace</p>
          </div>
        </div>

        <nav className="topnav" aria-label="Primary">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                isActive ? 'nav-pill nav-pill--active' : 'nav-pill'
              }
            >
              {item.label}
            </NavLink>
          ))}
          {isAuthenticated ? (
            <button type="button" className="nav-pill nav-pill--button" onClick={() => void handleLogout()}>
              Sign out{currentUser ? ` · ${currentUser.username}` : ''}
            </button>
          ) : (
            <NavLink to="/login" className={({ isActive }) => (isActive ? 'nav-pill nav-pill--active' : 'nav-pill')}>
              Sign in
            </NavLink>
          )}
        </nav>
      </header>

      {notifications.length > 0 ? (
        <div className="toast-stack" aria-live="polite">
          {notifications.map((notification) => (
            <div
              key={notification.id}
              className={
                notification.tone === 'success' ? 'toast toast--success' : 'toast toast--info'
              }
            >
              <span>{notification.text}</span>
              <button
                type="button"
                className="toast__close"
                onClick={() => dismissNotification(notification.id)}
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <Outlet />

      <footer className="app-footer">
        <p>VLMS frontend prototype with shared mock API, uploads, search, playback, and admin workflows.</p>
        <p>Local state persists while the app session is open.</p>
      </footer>
    </div>
  )
}