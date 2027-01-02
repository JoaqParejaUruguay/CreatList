# BattleLists

PWA para armar listas de ejército de **Warhammer Age of Sigmar 4e** y
**Warhammer 40,000 11ª edición** (por ahora Space Marines). Frontend en
Vite + React + TypeScript (Tailwind v4, instalable/offline vía `vite-plugin-pwa`) con
login y sincronización de listas por usuario contra un backend Express + MongoDB.

Al crear una lista se elige el juego:

- **Age of Sigmar**: wizard de facción, formación, regimientos, tácticas y manifestaciones.
- **Warhammer 40k**: wizard de facción (agrupada en Imperio / Caos / Xenos) y
  destacamentos. Una lista suma destacamentos hasta **3 DP**, con contador en el
  selector y "Editar destacamentos" desde la lista; los potenciadores salen de todos los
  destacamentos elegidos, y la app avisa si se pasa de 3 DP o si un potenciador no
  corresponde. La **Force Disposition** se muestra como etiquetas.

## Arquitectura

- **Frontend** (`src/`): SPA React. Las listas viven en IndexedDB (Dexie) como cache
  reactiva. Al iniciar sesión se hidrata desde el servidor; cada cambio se sincroniza
  de vuelta como snapshot (`src/sync.ts`). Mongo es la fuente de verdad.
- **Backend** (`server/app.js`): app Express con auth JWT (`bcryptjs` + `jsonwebtoken`)
  y estado por usuario en MongoDB. Reutilizable en dos modos:
  - **Local**: `server/index.js` hace `app.listen()` (dev contra Mongo en Docker).
  - **Serverless (Vercel)**: `api/index.js` exporta la app como Vercel Function.
- La conexión a Mongo es lazy y se cachea para reusarse entre invocaciones serverless;
  si falla, el siguiente request reintenta en vez de quedarse con la promesa rechazada.
- Health checks: `GET /api/health` (la API responde) y `GET /api/health/db`
  (**temporal**, para diagnosticar producción: indica si `MONGODB_URI`/`JWT_SECRET`
  existen y hace un ping a Mongo, sin exponer credenciales).

## Desarrollo local

Requisitos: Node 22+, y un MongoDB local. Si usás Docker:

```bash
docker run -d --name battlelists-mongo -p 27017:27017 mongo:7
# (o reutilizá un contenedor existente: docker start <nombre>)
```

Luego:

```bash
npm install
cp .env.example .env      # ajustá los valores (ver abajo)
npm run dev:all           # levanta API (3001) + Vite juntos
```

- `npm run dev` — solo el frontend (Vite).
- `npm run server` — solo la API.
- `npm run dev:all` — ambos (con `concurrently`).
- `npm run build` — `tsc -b && vite build`.
- `npm run lint` — ESLint.

En dev, Vite hace proxy de `/api` → `http://localhost:3001` (ver `vite.config.ts`).

### Variables de entorno (`.env`, local)

| Variable       | Ejemplo (local)                              | Descripción                                  |
| -------------- | -------------------------------------------- | -------------------------------------------- |
| `MONGODB_URI`  | `mongodb://localhost:27017/BattleLists`      | Conexión a Mongo. El nombre de la base sale del path. |
| `JWT_SECRET`   | `<hex aleatorio de 32 bytes>`                | Secreto para firmar los JWT.                 |
| `PORT`         | `3001`                                       | Puerto de la API local.                      |

Generá un `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`.env` está en `.gitignore`: no se commitea.

## Instalar como PWA en iPhone (12/13)

Una vez desplegada en la URL de Vercel: abrir en **Safari** → botón **Compartir** →
**Añadir a pantalla de inicio**. La app se instala con su ícono y arranca en pantalla
completa (modo `standalone`), con launch screen para iPhone 12/13/14 (1170×2532).

Los assets (íconos `pwa-*`, `maskable-icon-*`, `apple-touch-icon-*` y `apple-splash-*`)
viven en `public/` y se regeneran desde `public/favicon.svg` con:

```bash
npm run generate-pwa-assets
```

## CI/CD (GitHub Actions → Vercel)

El workflow `.github/workflows/ci.yml` corre en push y PR a `main`:

1. **`ci`**: `npm ci` → lint → typecheck + build → **smoke test del backend** (levanta un
   MongoDB efímero como service container, arranca el server y prueba register/login/state).
2. **`deploy`**: solo en push a `main`, despliega a Vercel con la CLI
   (`vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod`).

### Deploy manual

Sin pasar por GitHub Actions, con el proyecto ya linkeado (`.vercel/project.json`):

```bash
npx vercel --prod
```

### Secrets de GitHub (Settings → Secrets and variables → Actions)

| Secret              | De dónde sale                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `VERCEL_TOKEN`      | Vercel → Account Settings → Tokens → *Create Token*.                 |
| `VERCEL_ORG_ID`     | Corré `vercel link` en el proyecto; queda en `.vercel/project.json`. |
| `VERCEL_PROJECT_ID` | Idem (`.vercel/project.json`).                                       |

> Tip: `npm i -g vercel && vercel link` en la carpeta del repo genera
> `.vercel/project.json` con `orgId` y `projectId`. La carpeta `.vercel` se ignora.

### Variables de entorno en Vercel (Project → Settings → Environment Variables)

El backend serverless las necesita **en runtime** (no en build):

| Variable      | Valor (producción)                                                  |
| ------------- | ------------------------------------------------------------------- |
| `MONGODB_URI` | Connection string de **MongoDB Atlas** (Vercel no llega a tu Mongo local). |
| `JWT_SECRET`  | Un secreto distinto al de dev (hex aleatorio de 32 bytes).          |

Crealas para el entorno *Production* (y *Preview* si querés deploys de PR).

### MongoDB en producción

Como Vercel corre serverless en la nube, **no** puede acceder al Mongo local de Docker.
Usá un cluster gestionado (ej. **MongoDB Atlas**, free tier alcanza) y poné su connection
string en `MONGODB_URI`. Acordate de permitir el acceso desde Vercel en Atlas
(Network Access → `0.0.0.0/0`, o el rango de Vercel).

---

## Datos de Warhammer 40k (Wahapedia)

`scripts/fetch-wahapedia.ts` descarga los datos de **40k 11ª edición** desde la
exportación oficial de Wahapedia y genera un JSON por facción en `data/wh40k/`.
Por defecto: **Space Marines sin suplementos**. Después, `build-wh40k-data` genera la
versión liviana que usa la app (`src/wh40k/`):

```bash
npm run fetch-wahapedia
npm run build-wh40k-data
```

En 11ª cada destacamento tiene **DP** (puntos de destacamento): una lista suma
destacamentos hasta **3 DP**.

| Opción                   | Qué hace                                                        |
| ------------------------ | --------------------------------------------------------------- |
| `--faction=necrons`      | Otra facción (el slug de su URL en Wahapedia)                    |
| `--include-supplements`  | Incluye unidades de suplementos (Blood Angels, Dark Angels, …)   |
| `--refresh`              | Vuelve a descargar los CSV en vez de usar `.cache/wh40k11ed/`    |
| `--edition=10`           | Datos de 10ª edición (sin DP) en vez de 11ª                      |
| `--mongo`                | Además guarda en MongoDB (`wh40k_units` y `wh40k_factions`), usando `MONGODB_URI` del `.env` |

Ejemplo: `npm run fetch-wahapedia -- --faction=necrons --mongo`

Por unidad trae perfiles, armas, opciones de equipo, habilidades, keywords, composición,
puntos y a quién puede liderar; además destacamentos (reglas, potenciadores,
estratagemas) y reglas de facción. Los textos de reglas vienen en HTML.

**Limitación:** la exportación no indica de qué suplemento es cada destacamento, así que
sin `--include-supplements` los destacamentos y estratagemas de suplementos pueden
aparecer igual.

Datos de Wahapedia: si publicás algo hecho con ellos, Wahapedia pide mencionarlos:
**"powered by Wahapedia"**.

---

<details>
<summary>Notas del template de Vite / ESLint type-aware</summary>

Para reglas de lint con tipos, ver
[typescript-eslint](https://typescript-eslint.io/) y reemplazar
`tseslint.configs.recommended` por `recommendedTypeChecked` en `eslint.config.js`
(requiere configurar `parserOptions.project`). Los scripts de scraping (`scripts/`)
están excluidos del lint por ahora.

</details>
