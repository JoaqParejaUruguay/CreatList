import { useAuth } from './AuthContext'

// Contenido del tab "Profile": datos de la cuenta y cierre de sesión.
// Las listas se guardan en MongoDB ligadas a este usuario, así que están
// disponibles en cualquier dispositivo donde inicie sesión.
export function ProfileView() {
  const { user, logout } = useAuth()

  return (
    <div className="px-1 py-2 space-y-6">
      <div className="rounded-2xl bg-slate-950/60 ring-1 ring-white/10 p-5">
        <p className="text-xs uppercase tracking-widest text-slate-400">Usuario</p>
        <p className="text-xl font-bold text-white mt-0.5">{user?.username}</p>
        {user?.email && <p className="text-sm text-slate-400 mt-1">{user.email}</p>}
      </div>

      <p className="text-xs text-slate-400 px-1 leading-relaxed">
        Tus listas se sincronizan con tu cuenta y quedan guardadas en la nube. Iniciá
        sesión en otro dispositivo con el mismo usuario para verlas ahí.
      </p>

      <button
        onClick={() => {
          if (confirm('¿Cerrar sesión?')) void logout()
        }}
        className="w-full bg-red-700 hover:bg-red-600 text-white font-semibold py-3 rounded-full transition-colors shadow"
      >
        Cerrar sesión
      </button>
    </div>
  )
}
