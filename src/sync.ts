// Sincronización Dexie <-> servidor.
//
// Mongo es la fuente de verdad. Dexie es una cache reactiva local:
//  - al iniciar sesión, `pullState` reemplaza el contenido local con el del servidor;
//  - cualquier cambio en las tablas dispara (con debounce) un `pushState` que envía el
//    snapshot completo del usuario al servidor.
//
// Como las listas de ejército son chicas, sincronizar el snapshot entero es más simple
// y seguro que reconciliar documento por documento.

import { db, type ArmyList, type ListUnit } from './db'
import { stateApi } from './auth/api'

let authToken: string | null = null
// Mientras está suspendido, los hooks de Dexie no disparan push (evita el "eco" cuando
// nosotros mismos escribimos lo que vino del servidor).
let suspended = false
let pushTimer: ReturnType<typeof setTimeout> | null = null

export function setSyncAuth(token: string | null) {
  authToken = token
}

function schedulePush() {
  if (suspended || !authToken) return
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => {
    pushTimer = null
    void pushState()
  }, 800)
}

async function pushState() {
  if (!authToken) return
  try {
    const [lists, units] = await Promise.all([db.lists.toArray(), db.units.toArray()])
    await stateApi.put(authToken, lists, units)
  } catch (err) {
    // Si falla, el próximo cambio reintentará. No bloqueamos la UI.
    console.warn('[sync] no se pudo guardar el estado en el servidor:', err)
  }
}

// Trae el estado del servidor y reemplaza el local. Debe llamarse con setSyncAuth ya hecho.
export async function pullState(token: string) {
  setSyncAuth(token)
  const { lists, units } = await stateApi.get(token)
  suspended = true
  try {
    await db.transaction('rw', db.lists, db.units, async () => {
      await db.lists.clear()
      await db.units.clear()
      if (lists.length) await db.lists.bulkPut(lists as ArmyList[])
      if (units.length) await db.units.bulkPut(units as ListUnit[])
    })
  } finally {
    suspended = false
  }
}

// Vacía la cache local (al cerrar sesión). No sincroniza al servidor.
export async function clearLocal() {
  setSyncAuth(null)
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  suspended = true
  try {
    await db.transaction('rw', db.lists, db.units, async () => {
      await db.lists.clear()
      await db.units.clear()
    })
  } finally {
    suspended = false
  }
}

// Registra los hooks que detectan cambios locales. Llamar una sola vez al arrancar.
let initialized = false
export function initSync() {
  if (initialized) return
  initialized = true
  for (const table of [db.lists, db.units]) {
    table.hook('creating', () => {
      schedulePush()
    })
    table.hook('updating', () => {
      schedulePush()
    })
    table.hook('deleting', () => {
      schedulePush()
    })
  }
}
