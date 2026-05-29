// Entry local del servidor API: levanta la app Express en un puerto (dev).
// En Vercel NO se usa este archivo; ahí la app corre como función serverless
// (ver api/index.js). La lógica vive en server/app.js.

import 'dotenv/config'
import app from './app.js'

const PORT = process.env.PORT || 3001

app.listen(PORT, () => {
  console.log(`[battlelists-api] escuchando en http://localhost:${PORT}`)
})
