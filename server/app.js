// App Express de BattleLists, reutilizable en dos modos:
//   - Standalone local: server/index.js hace app.listen() (dev con Mongo en Docker).
//   - Serverless en Vercel: api/index.js exporta esta app como handler.
//
// Por eso NADA de conexión a Mongo ni app.listen() en el tope del módulo: la
// conexión es lazy y se cachea (globalThis) para reusarse entre invocaciones
// "warm" de la función serverless. Las env vars (MONGODB_URI, JWT_SECRET) se leen
// en tiempo de request, no al importar.

import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { MongoClient, ObjectId } from 'mongodb'

// --- Conexión Mongo lazy + cacheada ---------------------------------------

const cache = (globalThis.__battlelistsMongo ??= {
  promise: null,
  db: null,
})

async function getDb() {
  if (cache.db) return cache.db
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('Falta MONGODB_URI')
  if (!cache.promise) {
    // El nombre de la base sale del path de la URI (".../BattleLists").
    const dbName = new URL(uri).pathname.replace(/^\//, '') || 'BattleLists'
    cache.promise = new MongoClient(uri).connect().then(async (client) => {
      const db = client.db(dbName)
      // Índices únicos (idempotente): un usuario por username/email, un estado por userId.
      await Promise.all([
        db.collection('users').createIndex({ username: 1 }, { unique: true }),
        db.collection('users').createIndex({ email: 1 }, { unique: true, sparse: true }),
        db.collection('userState').createIndex({ userId: 1 }, { unique: true }),
      ])
      cache.db = db
      return db
    })
    // Si la conexión falla no dejamos la promesa rechazada cacheada: el próximo
    // request vuelve a intentar en vez de fallar para siempre en esa instancia.
    cache.promise.catch(() => {
      cache.promise = null
    })
  }
  return cache.promise
}

const usersCol = async () => (await getDb()).collection('users')
const statesCol = async () => (await getDb()).collection('userState')

// --- Helpers ---------------------------------------------------------------

const TOKEN_TTL = '30d'

function jwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('Falta JWT_SECRET')
  return secret
}

function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), username: user.username }, jwtSecret(), {
    expiresIn: TOKEN_TTL,
  })
}

// Devuelve el usuario sin el hash de contraseña.
function publicUser(user) {
  return {
    id: user._id.toString(),
    username: user.username,
    email: user.email ?? null,
    createdAt: user.createdAt,
  }
}

// Middleware: exige un Bearer token válido y deja req.userId disponible.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return res.status(401).json({ error: 'No autenticado' })
  try {
    const payload = jwt.verify(token, jwtSecret())
    req.userId = payload.sub
    next()
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada' })
  }
}

// Mismas reglas que el loginSchema de la app de referencia.
function validateCredentials(username, password) {
  if (typeof username !== 'string' || username.trim().length < 3)
    return 'El usuario debe tener al menos 3 caracteres'
  if (typeof password !== 'string' || password.length < 6)
    return 'La contraseña debe tener al menos 6 caracteres'
  return null
}

// --- App -------------------------------------------------------------------

const app = express()
app.use(cors())
app.use(express.json({ limit: '5mb' }))

app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body ?? {}
    const invalid = validateCredentials(username, password)
    if (invalid) return res.status(400).json({ error: invalid })

    const cleanUsername = username.trim()
    const cleanEmail =
      typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : undefined

    const users = await usersCol()
    if (await users.findOne({ username: cleanUsername }))
      return res.status(409).json({ error: 'El usuario ya se encuentra registrado' })
    if (cleanEmail && (await users.findOne({ email: cleanEmail })))
      return res.status(409).json({ error: 'Este correo ya se encuentra registrado' })

    const passwordHash = await bcrypt.hash(password, 12)
    const now = new Date()
    // Sin email NO incluimos el campo (si lo guardáramos como null, el índice único
    // sparse igual lo indexaría y dos usuarios sin email chocarían con E11000).
    const doc = {
      username: cleanUsername,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    }
    if (cleanEmail) doc.email = cleanEmail
    const result = await users.insertOne(doc)
    const user = { _id: result.insertedId, username: cleanUsername, email: cleanEmail, createdAt: now }
    return res.status(201).json({ token: signToken(user), user: publicUser(user) })
  } catch (err) {
    console.error('register error', err)
    return res.status(500).json({ error: 'No se pudo crear el usuario' })
  }
})

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body ?? {}
    if (typeof username !== 'string' || typeof password !== 'string')
      return res.status(400).json({ error: 'Datos inválidos' })

    const users = await usersCol()
    const user = await users.findOne({ username: username.trim() })
    if (!user) return res.status(401).json({ error: 'Usuario o contraseña inválidos' })

    const ok = await bcrypt.compare(password, user.password)
    if (!ok) return res.status(401).json({ error: 'Usuario o contraseña inválidos' })

    return res.json({ token: signToken(user), user: publicUser(user) })
  } catch (err) {
    console.error('login error', err)
    return res.status(500).json({ error: 'No se pudo iniciar sesión' })
  }
})

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const users = await usersCol()
    const user = await users.findOne({ _id: new ObjectId(req.userId) })
    if (!user) return res.status(401).json({ error: 'Sesión inválida' })
    return res.json({ user: publicUser(user) })
  } catch (err) {
    console.error('me error', err)
    return res.status(500).json({ error: 'Error del servidor' })
  }
})

// Estado del usuario (listas + unidades) como snapshot completo en un solo doc.
app.get('/api/state', requireAuth, async (req, res) => {
  try {
    const states = await statesCol()
    const doc = await states.findOne({ userId: req.userId })
    return res.json({ lists: doc?.lists ?? [], units: doc?.units ?? [] })
  } catch (err) {
    console.error('get state error', err)
    return res.status(500).json({ error: 'Error del servidor' })
  }
})

app.put('/api/state', requireAuth, async (req, res) => {
  try {
    const { lists, units } = req.body ?? {}
    if (!Array.isArray(lists) || !Array.isArray(units))
      return res.status(400).json({ error: 'Se esperaban arrays "lists" y "units"' })

    const states = await statesCol()
    await states.updateOne(
      { userId: req.userId },
      { $set: { lists, units, updatedAt: new Date() } },
      { upsert: true },
    )
    return res.json({ ok: true })
  } catch (err) {
    console.error('put state error', err)
    return res.status(500).json({ error: 'Error del servidor' })
  }
})

app.get('/api/health', (_req, res) => res.json({ ok: true }))

// Diagnóstico TEMPORAL de la conexión a Mongo en producción. No expone secretos:
// solo dice si las env vars existen y el tipo/mensaje del error (sin credenciales).
app.get('/api/health/db', async (_req, res) => {
  const env = {
    MONGODB_URI: Boolean(process.env.MONGODB_URI),
    JWT_SECRET: Boolean(process.env.JWT_SECRET),
  }
  try {
    const db = await getDb()
    await db.command({ ping: 1 })
    return res.json({ ok: true, env, db: db.databaseName })
  } catch (err) {
    const message = String(err?.message ?? err).replace(/\/\/[^@/\s]*@/g, '//***@')
    return res.status(500).json({ ok: false, env, error: { name: err?.name, message } })
  }
})

export default app
