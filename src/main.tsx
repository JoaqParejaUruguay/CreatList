import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider, useAuth } from './auth/AuthContext'
import { Login } from './auth/Login'
import { initSync } from './sync'

// Registra los hooks de sincronización Dexie <-> servidor una sola vez.
initSync()

// Decide qué mostrar según el estado de autenticación.
function Gate() {
  const { status } = useAuth()

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-slate-400">
        <span className="text-sm tracking-widest animate-pulse">CARGANDO…</span>
      </div>
    )
  }

  if (status === 'unauthed') return <Login />

  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <Gate />
    </AuthProvider>
  </StrictMode>,
)
