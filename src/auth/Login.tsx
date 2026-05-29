import { useState } from 'react'
import { useAuth } from './AuthContext'

// Pantalla de login + registro. Misma estructura que el login de referencia
// (campos, ojo para ver la contraseña, validación, mensajes de error) pero sin
// el logo de aquella app y con la paleta oscura/roja de BattleLists.
export function Login() {
  const { login, register } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isRegister = mode === 'register'

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return
    setError(null)

    if (username.trim().length < 3) {
      setError('El usuario debe tener al menos 3 caracteres')
      return
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres')
      return
    }

    setSubmitting(true)
    try {
      if (isRegister) {
        await register(username.trim(), password, email.trim() || undefined)
      } else {
        await login(username.trim(), password)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo salió mal')
      setSubmitting(false)
    }
  }

  function switchMode() {
    setMode((m) => (m === 'login' ? 'register' : 'login'))
    setError(null)
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-8 bg-slate-900 text-slate-100">
      {/* Marca de la app (en vez del logo de la app de referencia) */}
      <h1 className="mb-1 text-3xl font-black tracking-widest text-white">BATTLELISTS</h1>
      <p className="mb-8 text-xs uppercase tracking-[0.3em] text-slate-400">Armado de listas</p>

      <div className="w-full max-w-sm">
        <h2 className="text-lg font-medium text-slate-100 mb-6">
          {isRegister ? 'Crear cuenta' : 'Inicio de sesión'}
        </h2>

        {error && (
          <div className="mb-4 p-3 bg-red-950/60 border border-red-800 rounded-lg">
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          {/* Usuario */}
          <div className="relative">
            <input
              id="username"
              name="username"
              type="text"
              placeholder="Usuario"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-3 border border-slate-700 rounded-lg bg-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-transparent"
            />
          </div>

          {/* Email (solo registro, opcional) */}
          {isRegister && (
            <div className="relative">
              <input
                id="email"
                name="email"
                type="email"
                placeholder="Email (opcional)"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 border border-slate-700 rounded-lg bg-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-transparent"
              />
            </div>
          )}

          {/* Contraseña */}
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Contraseña"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-slate-700 rounded-lg bg-slate-800 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-red-600 focus:border-transparent pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 z-10"
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {showPassword ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                )}
              </svg>
            </button>
          </div>

          {/* Botón principal */}
          <div className="flex justify-center pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-1/2 bg-red-700 hover:bg-red-600 disabled:opacity-60 text-white font-semibold text-lg py-3 px-4 rounded-full focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-slate-900 transition-colors shadow-sm"
            >
              {submitting ? '…' : isRegister ? 'Registrarme' : 'Iniciar'}
            </button>
          </div>
        </form>

        {/* Alternar login / registro */}
        <div className="mt-6 flex justify-between items-center text-sm">
          <span className="text-slate-400">
            {isRegister ? '¿Ya tenés cuenta?' : '¿Eres nuevo?'}
          </span>
          <button
            type="button"
            onClick={switchMode}
            className="text-red-400 hover:text-red-300 underline font-semibold"
          >
            {isRegister ? 'Iniciá sesión' : '¡Regístrate aquí!'}
          </button>
        </div>
      </div>
    </div>
  )
}
