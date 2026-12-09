import React, { useCallback, useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './modules/modules/LoginPage.jsx'
import { Profile } from './modules/modules/profile_page/Profile.jsx'
import Reception from './modules/reception/reception.jsx'
import HomePage from './Pages/HomePage.jsx'
import { StudentProvider } from './Services/StudentContext.jsx'
import { useStudent } from './Services/useStudent.js'
import ChangePasswordPage from './modules/modules/ChangePasswordPage.jsx'
import DailyRoomAssignments from './modules/reception/DailyRoomAssignments.jsx'
import ReceptionTvView from './modules/reception/ReceptionTvView.jsx'
import { getStoredReceptionTvToken } from './modules/reception/receptionTvToken.js'

function NotFoundPage() {
  return (
    <div style={{ padding: '2rem', textAlign: 'center' }}>
      <h2>404 - Página no encontrada</h2>
      <Link to="/login">Volver al login</Link>
    </div>
  )
  
}

function ProtectedRoute({ children, role, allowPasswordChange = false }) {
  const { user, loadingSession } = useStudent()
  if (loadingSession && !user) return <main className="route-loading" aria-live="polite">Cargando sesión...</main>
  if (!user) return <Navigate to="/login" replace />
  // La cuenta "monitor" entra a recepción en modo solo lectura.
  const allowed = !role || user.role === role || (role === 'reception' && user.role === 'monitor')
  if (!allowed) {
    const message = role === 'reception' ? 'No tienes permisos de Recepción para acceder a este módulo.' : 'No tienes permisos para acceder a este módulo.'
    return <main className="route-denied"><p role="alert">{message}</p><Link to={['reception', 'monitor'].includes(user.role) ? '/recepcion' : '/home'}>Volver a mi panel</Link></main>
  }
  if (user.role === 'student' && user.mustChangePassword && !allowPasswordChange) return <Navigate to="/actualizar-password" replace />
  return children
}

function ReceptionTvRoute() {
  const { user, loadingSession } = useStudent()
  const [authorized, setAuthorized] = useState(() => Boolean(getStoredReceptionTvToken()))
  const authorize = useCallback(() => setAuthorized(true), [])

  if (authorized || ['reception', 'monitor'].includes(user?.role)) return <ReceptionTvView onTokenIssued={authorize} />
  if (loadingSession && !user) return <main className="route-loading" aria-live="polite">Cargando sesión...</main>
  if (!user) return <Navigate to="/login" replace />
  return <main className="route-denied"><p role="alert">No tienes permisos de Recepción para acceder a este módulo.</p><Link to={user.role === 'reception' ? '/recepcion' : '/home'}>Volver a mi panel</Link></main>
}

export default function App() {
  return <StudentProvider>
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/actualizar-password" element={<ProtectedRoute role="student" allowPasswordChange><ChangePasswordPage /></ProtectedRoute>} />
      <Route path="/perfil" element={<ProtectedRoute role="student"><Profile /></ProtectedRoute>} />
      <Route path="/recepcion" element={<ProtectedRoute role="reception"><Reception /></ProtectedRoute>} />
      <Route path="/recepcion/asignacion-diaria" element={<ProtectedRoute role="reception"><DailyRoomAssignments /></ProtectedRoute>} />
      <Route path="/recepcion/pantalla-tv" element={<ReceptionTvRoute />} />
      <Route path="/home" element={<ProtectedRoute role="student"><HomePage /></ProtectedRoute>} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  </StudentProvider>
}
