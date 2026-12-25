# Web / PWA Deployment

This project has one React frontend in `frontend/` that powers the browser PWA and, later, the Android Capacitor build. The FastAPI backend is unchanged and is consumed through `VITE_API_URL`.

## Live deployment shape

```text
Phone browser -> Vercel/Netlify (React PWA, HTTPS) -> Render/Railway (FastAPI, HTTPS) -> Postgres
                         |                                   |
                    service worker                     /health + /api/*
```

Recommended public addresses:

- Frontend: `https://your-app.vercel.app` or `https://your-domain.com`
- Backend: `https://your-api.onrender.com` or `https://your-api.up.railway.app`

The frontend and backend are separate origins, so set both `CORS_ORIGINS` on the backend and `VITE_API_URL` on the frontend.

## Run locally

### Backend

```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --reload
```

The API is available at `http://127.0.0.1:8000`; health check: `http://127.0.0.1:8000/health`.

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Leave `VITE_API_URL` empty locally so Vite proxies `/auth`, `/api`, `/health`, and `/ws` to the backend.

For a phone on the same Wi-Fi, use your computer’s LAN IP:

```env
VITE_API_URL=http://192.168.1.10:8000
VITE_WS_URL=ws://192.168.1.10:8000
```

Then start the frontend with `npm run dev -- --host` and allow port 8000 through the firewall. PWA installation requires HTTPS or `localhost`; use the deployed HTTPS URL for a real install test.

## Production environment variables

### Backend (`Render`, `Railway`, VM, or container)

```env
ENVIRONMENT=production
APP_NAME=City Traffic Updates
APP_BASE_URL=https://your-frontend-domain.com
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require
SECRET_KEY=<long-random-secret>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
COOKIE_SECURE=true
CORS_ORIGINS=https://your-frontend-domain.com,https://your-app.vercel.app,http://localhost,https://localhost,capacitor://localhost
SECURITY_HEADERS_ENABLED=true
HSTS_ENABLED=true
TRUST_PROXY_HEADERS=true
ADMIN_EMAIL=<admin-email>
ADMIN_PASSWORD=<strong-admin-password>
ADMIN_API_KEY=<long-random-admin-key>
```

Generate secrets:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

`CORS_ORIGINS` must contain the exact HTTPS frontend origin, with no trailing slash. It is also used to authorize WebSocket upgrades from the deployed PWA and Android WebView.

`APP_BASE_URL` should point to the frontend because password reset links open `/reset-password` there.

### Frontend (`Vercel`, `Netlify`)

```env
VITE_API_URL=https://your-api.onrender.com
VITE_WS_URL=wss://your-api.onrender.com
```

`VITE_API_URL` is embedded at build time. Rebuild after changing it. If the API is reverse-proxied under the frontend domain, leave them empty and proxy `/auth`, `/api`, `/health`, and `/ws`.

## Deploy backend to Render

1. Create a managed PostgreSQL database and copy its external connection string.
2. Create a new **Web Service** from this repository.
3. Runtime: `Python 3.12`.
4. Build command:

```bash
pip install -r requirements.txt
```

5. Start command:

```bash
alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}
```

6. Add every backend production variable above.
7. Confirm `https://your-api.onrender.com/health` returns `{"success":true,"data":{"status":"ok"},"message":"Success"}`.

## Deploy backend to Railway

1. Create a project, add PostgreSQL, and generate `DATABASE_URL`.
2. Deploy from this repository; the included `Dockerfile` is detected automatically.
3. Set `PORT=8000` if Railway does not provide it.
4. Add the backend production variables above.
5. Confirm `/health` over HTTPS.

The included `Dockerfile` runs Alembic before Uvicorn and listens on `$PORT`. The included `docker-compose.yml` runs the same API with local PostgreSQL:

```powershell
docker compose up --build
```

## Deploy frontend to Vercel

1. Import the repository.
2. Set **Root Directory** to `frontend`.
3. Framework: `Vite`.
4. Build command: `npm run build`.
5. Output directory: `dist`.
6. Add `VITE_API_URL` and `VITE_WS_URL`.
7. Deploy. `frontend/vercel.json` supplies SPA rewrites and cache headers.

CLI alternative:

```powershell
cd frontend
npx vercel --prod
```

After deployment, open the Vercel HTTPS URL on a phone. Chrome: **Menu -> Install app**. iOS Safari: **Share -> Add to Home Screen**.

## Deploy frontend to Netlify

1. Import the repository. Root `netlify.toml` sets `base = "frontend"` automatically.
2. Build command: `npm run build`.
3. Publish directory: `dist`.
4. Add `VITE_API_URL` and `VITE_WS_URL`.
5. Deploy. Root `netlify.toml` supplies SPA redirects and cache headers; `frontend/netlify.toml` supports deploying the frontend directory directly.

## PWA checklist

- `frontend/public/manifest.json` provides name, theme colors, standalone display, shortcuts, and 192/512 icons.
- `frontend/public/icons/` contains regular and maskable icons plus the Apple touch icon.
- `frontend/public/sw.js` caches the app shell, serves cached screens offline, and leaves `/api/*`, `/auth/*`, and `/health` network-only.
- `frontend/public/offline.html` is the offline fallback.
- `frontend/public/splash/` contains iOS startup images.
- `PWAInstallPrompt` shows the native install prompt where supported and iOS guidance elsewhere.
- Service workers require HTTPS (or localhost). They are registered only in production builds.

## HTTPS and security notes

- Never use `CORS_ORIGINS=*` in production.
- Set `COOKIE_SECURE=true` and `HSTS_ENABLED=true` only when HTTPS is active everywhere.
- Keep `TRUST_PROXY_HEADERS=true` only behind a trusted proxy such as Render/Railway/Cloud Run.
- Do not commit real `.env`, secrets, or database files.
- Use a custom domain with managed TLS for the cleanest PWA and install experience.

## Verify the live web app

1. Open `https://your-frontend-domain.com/health` only if the API is proxied there; otherwise open the API URL directly.
2. Register or sign in.
3. Load Dashboard, Live traffic, Incidents, Cities, Profile, and Settings.
4. Confirm live status indicator connects through `wss://`.
5. Install the PWA, close it, reopen it from the home screen, then toggle airplane mode and confirm the offline screen or cached app shell appears.
