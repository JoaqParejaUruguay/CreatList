import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { authApi, type PublicUser } from './api'
import { clearLocal, pullState, setSyncAuth } from '../sync'

const TOKEN_KEY = 'battlelists_token'

type Status = 'loading' | 'unauthed' | 'authed'

interface AuthContextValue {
  status: Status
  user: PublicUser | null
  login: (username: string, password: string) => Promise<void>
  register: (username: string, password: string, email?: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  // Si no hay token guardado arrancamos directo en 'unauthed' (evita un setState
  // síncrono dentro del efecto); si lo hay, 'loading' mientras lo validamos.
  const [status, setStatus] = useState<Status>(() =>
    localStorage.getItem(TOKEN_KEY) ? 'loading' : 'unauthed',
  )
  const [user, setUser] = useState<PublicUser | null>(null)

  // Deja la sesión lista: guarda el token, hidrata Dexie desde el servidor y marca authed.
  async function establishSession(token: string, nextUser: PublicUser) {
    localStorage.setItem(TOKEN_KEY, token)
    setSyncAuth(token)
    await pullState(token)
    setUser(nextUser)
    setStatus('authed')
  }

  // Al montar: si hay token guardado, validarlo y restaurar la sesión.
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) return // ya arrancamos en 'unauthed'
    let cancelled = false
    authApi
      .me(token)
      .then(({ user: u }) => {
        if (!cancelled) return establishSession(token, u)
      })
      .catch(() => {
        if (cancelled) return
        localStorage.removeItem(TOKEN_KEY)
        setSyncAuth(null)
        setStatus('unauthed')
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function login(username: string, password: string) {
    const { token, user: u } = await authApi.login({ username, password })
    await establishSession(token, u)
  }

  async function register(username: string, password: string, email?: string) {
    const { token, user: u } = await authApi.register({ username, password, email })
    await establishSession(token, u)
  }

  async function logout() {
    localStorage.removeItem(TOKEN_KEY)
    await clearLocal()
    setUser(null)
    setStatus('unauthed')
  }

  return (
    <AuthContext.Provider value={{ status, user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
