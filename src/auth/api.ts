// Cliente HTTP mínimo para la API de BattleLists. En dev, Vite hace proxy de /api
// hacia el servidor Express (ver vite.config.ts).

const BASE = '/api'

export interface PublicUser {
  id: string
  username: string
  email: string | null
  createdAt: string
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Error de red')
  }
  return data as T
}

export const authApi = {
  register: (body: { username: string; email?: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { username: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  me: (token: string) => request<{ user: PublicUser }>('/auth/me', {}, token),
}

export const stateApi = {
  get: (token: string) =>
    request<{ lists: unknown[]; units: unknown[] }>('/state', {}, token),

  put: (token: string, lists: unknown[], units: unknown[]) =>
    request<{ ok: true }>('/state', { method: 'PUT', body: JSON.stringify({ lists, units }) }, token),
}
