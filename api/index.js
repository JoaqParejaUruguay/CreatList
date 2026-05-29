// Entry serverless para Vercel. Una Vercel Function recibe (req, res), y una app
// Express ES exactamente ese handler, así que la exportamos directamente.
// vercel.json reescribe /api/(.*) hacia acá; Express ve la URL original
// (p. ej. /api/auth/login) y matchea sus rutas.
//
// Las env vars (MONGODB_URI, JWT_SECRET) se configuran en el proyecto de Vercel.
// MONGODB_URI debe apuntar a una base accesible desde Vercel (MongoDB Atlas).
export { default } from '../server/app.js'
