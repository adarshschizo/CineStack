import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactElement } from 'react'
import './App.css'
import { AppShell } from './components/AppShell'
import { useVlms } from './context/VlmsContext'
import { AdminPage } from './pages/AdminPage'
import { HomePage } from './pages/HomePage'
import { PlayerPage } from './pages/PlayerPage'
import { LoginPage } from './pages/LoginPage'
import { UploadPage } from './pages/UploadPage'

function ProtectedRoute({ children }: { children: ReactElement }) {
  const { authLoading, isAuthenticated } = useVlms()
  const location = useLocation()

  if (authLoading) {
    return (
      <main className="page-shell">
        <section className="content-section auth-page">
          <p className="status-copy">Checking your session...</p>
        </section>
      </main>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return children
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/upload"
          element={
            <ProtectedRoute>
              <UploadPage />
            </ProtectedRoute>
          }
        />
        <Route path="/player" element={<PlayerPage />} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default App