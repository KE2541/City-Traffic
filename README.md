# City Traffic Updates

A FastAPI app that shows live traffic conditions for searchable roads in cities
around the world, lets motorists report incidents, and pushes real-time updates
to connected web and native mobile clients over WebSockets. The UI is a React
single-page app in `frontend/` (also packaged for Android with Capacitor),
served by FastAPI from `frontend/dist` in production.

## Features

- Responsive layout that adapts to phones, tablets, and desktops,
  plus an Android build via Capacitor.
- Email/password signup and login with JWT access + refresh tokens stored in
  secure, HTTP-only cookies. Bearer tokens also work for Android/iOS clients.
- City selector covering cities worldwide, with server-side city filtering.
- Search for any road or route, including roads added after app startup such as
  **Langata Road**, **Kiambu Road**, **Jogoo Road**, and **Limuru Road**.
- Live traffic dashboard with status filters, real-time WebSocket updates, and
  automatic refresh every 30 seconds.
- Incident reporting (accidents, roadwork, closures, flooding) with instant
  broadcast to every connected client.
- PWA support: installable manifest, theme color, icon, and offline app shell.
- Native mobile integration endpoints under `/api/mobile/*`, configurable CORS,
  and WebSocket token authentication via `?token=...`.
- Role-based **admin area** in the SPA, backed by `/api/admin/*`, for managing
  cities, routes, traffic updates, incidents, and users. Admin changes are
  broadcast instantly to the front end over `/ws/traffic`.
- No demo account. Sign up normally, or use the seeded back-office administrator.

## Tech stack

- FastAPI + Starlette + Uvicorn
- SQLAlchemy 2.0 (SQLite by default, PostgreSQL in Docker)
- React 19, React Router, Vite, Tailwind CSS, Capacitor (Android), PWA service worker
- Pydantic v2 / pydantic-settings for configuration
- PyJWT + bcrypt for authentication
- pytest + FastAPI TestClient for tests

## Project structure
```
main.py              # ASGI entry point (uvicorn main:app)
app/
  main.py            # App factory, lifespan, CORS, health check, SPA serving
  config.py          # Settings loaded from environment / .env
  database.py        # Engine + session factory
  models.py          # User, City, Route, TrafficUpdate, Incident, subscriptions
  schemas.py         # Pydantic request/response models
  security.py        # Password hashing + JWT helpers
  security_headers.py # Security response headers / CSP
  ip_ban.py          # Failed-login IP bans
  dependencies.py    # Auth dependencies
  admin_auth.py      # Admin role dependency
  premium.py         # Subscription / premium gating
  mpesa_service.py, paypal_service.py, stripe_service.py  # Payments
  subscription_service.py
  seed.py            # Administrator, cities, routes, incidents
  simulator.py       # Random traffic update generator
  ws.py              # WebSocket connection manager + broadcasts
  routers/           # auth, traffic, incidents, mobile, admin, subscriptions
frontend/            # React SPA (Vite + Capacitor); build output in frontend/dist
scripts/
  simulate_traffic.py
tests/               # auth, traffic, features, security, websocket, paypal, docs
alembic/versions/    # 0001 initial, 0002 global cities/admin, 0003 subscriptions
deploy/
  server-hardening.sh, letsencrypt.sh
cloudbuild.yaml      # Docker build + Cloud Run deploy
docker-compose.yml
netlify.toml         # Optional static hosting for the SPA
```

## Setup

Requires Python 3.11+ (tested on 3.12) and Node.js 20+ for the frontend.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # Windows PowerShell
pip install -r requirements.txt
Copy-Item .env.example .env        # Windows
```

Generate real secrets and put them in `.env`:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"  # SECRET_KEY
python -c "import secrets; print(secrets.token_urlsafe(32))"  # ADMIN_API_KEY
```

### Configuration

All settings are loaded from environment variables (or `.env`) by `app/config.py`.

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_NAME` | Display name used by the app | `City Traffic Updates` |
| `ENVIRONMENT` | Environment label | `development` |
| `APP_BASE_URL` | Base URL for password reset links | `http://127.0.0.1:8000` |
| `SECRET_KEY` | JWT signing secret | insecure dev value |
| `ALGORITHM` | JWT algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token lifetime | `30` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token lifetime | `7` |
| `COOKIE_SECURE` | Set `true` behind HTTPS | `false` |
| `CORS_ORIGINS` | Comma-separated origins for mobile clients | `*` |
| `SECURITY_HEADERS_ENABLED` | Add CSP, nosniff, frame/referrer/permissions headers | `true` |
| `HSTS_ENABLED` | Add HSTS + `upgrade-insecure-requests` (HTTPS only) | `false` |
| `HSTS_MAX_AGE_SECONDS` | HSTS `max-age` | `31536000` |
| `LOGIN_BAN_ENABLED` | Ban IPs after repeated failed logins | `true` |
| `LOGIN_BAN_THRESHOLD` | Failed logins before a ban | `10` |
| `LOGIN_BAN_WINDOW_MINUTES` | Window counted for failures | `10` |
| `LOGIN_BAN_DURATION_MINUTES` | Ban length | `30` |
| `TRUST_PROXY_HEADERS` | Use `X-Forwarded-For` for the client IP behind a trusted proxy | `false` |
| `DATABASE_URL` | SQLAlchemy database URL (SQLite, Postgres, or Neon) | `sqlite:///./traffic.db` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeded back-office administrator | see `.env.example` |
| `ADMIN_API_KEY` | Key for `/api/admin/simulate` | insecure dev value |
| `TRAFFIC_SIMULATION_INTERVAL_SECONDS` | Simulator default interval | `60` |

Never commit your real `.env`; it is listed in `.gitignore`.

## Run the app

Apply migrations first, then start the server:

```powershell
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

If your existing `traffic.db` was created by an older app version before Alembic
was used, stamp the original schema first:

```powershell
.\.venv\Scripts\alembic.exe stamp 0001_initial
.\.venv\Scripts\alembic.exe upgrade head
```

Build the SPA once so FastAPI can serve it, then open <http://127.0.0.1:8000>:

```bash
cd frontend && npm install && npm run build && cd ..
```

For frontend development instead, run `npm run dev` in `frontend/`; Vite
serves the SPA and proxies API calls to the backend.
 On first start the database is seeded with global
cities, searchable roads (including Langata, Kiambu, Jogoo, and Limuru roads),
incidents, and one administrator account.

### Accounts

There is no demo account. Create a motorist account from `/signup`.

The seeded back-office administrator uses `ADMIN_EMAIL` / `ADMIN_PASSWORD` from
your `.env`. Change the password after first login.

### Admin area

Open `/admin` in the app while logged in as an administrator. It supports:

- add cities for any part of the world;
- add/delete routes and publish traffic updates;
- resolve/reopen/delete incident reports;
- enable/disable users and grant/revoke admin roles;
- simulate an update and watch it sync to open dashboards instantly.

### Simulate live traffic

With the server running, push random updates (broadcast over WebSocket):

```powershell
python scripts/simulate_traffic.py --once
python scripts/simulate_traffic.py --interval 30
```

The script calls `POST /api/admin/simulate` with the `X-Admin-Key` header. To
simulate for a specific city, add `--url` with a query string or use the
`/api/admin/simulate/session` endpoint from the admin area.

## Mobile and native integration

- Web/PWA: open `/dashboard` on a phone and use **Add to Home Screen**.
- Android/iOS: call `/auth/login` or `/auth/signup` with JSON, store the returned
  `access_token` / `refresh_token` securely, and send `Authorization: Bearer <token>`
  on API requests.
- Refresh tokens can be sent in the refresh cookie or as JSON to `/auth/refresh`.
- WebSocket: connect to `/ws/traffic?token=<access_token>` and optionally
  `&city=Nairobi`. Send `{"type":"subscribe","city":"London"}` to change city.
- Use `/api/mobile/config`, `/api/mobile/cities`, and `/api/mobile/sync` for a
  compact mobile snapshot.

CORS is controlled with `CORS_ORIGINS`. Keep `*` for local development only and
set explicit HTTPS origins for production native/WebView clients.

## Run the tests

Tests use pytest with FastAPI's `TestClient` against a temporary SQLite
database (`test_traffic.db`), so they never touch development data.

```powershell
python -m pytest -v
```

Coverage includes auth, signup/login/logout, removed demo access, global city
selection, road search (Langata/Kiambu/Jogoo/Limuru), mobile endpoints, admin
role checks, admin CRUD, and simulation.

## Run with Docker (Postgres + app)

```powershell
docker compose up --build
```

This starts PostgreSQL 16 and the FastAPI app (as the non-root `appuser`) on
<http://127.0.0.1:8000>. Both ports are bound to loopback; set
`APP_HOST=0.0.0.0` only when placing the app behind a trusted reverse proxy.
Alembic migrations run before Uvicorn starts. Set `SECRET_KEY`,
`ADMIN_PASSWORD`, `ADMIN_API_KEY`, `CORS_ORIGINS`, and `COOKIE_SECURE=true`
behind TLS in your shell or `.env` before production use. Set
`APP_DATABASE_URL` to a Neon connection string to use serverless Postgres
instead of the local `db` service.

Stop and remove the stack (including the database volume) with:

```powershell
docker compose down -v
```

## Security hardening

Implemented in the app and container image:

- **Non-root container user** — the Dockerfile creates `appuser` (UID 10001),
  owns `/code`, and runs Uvicorn with `USER appuser`.
- **Patched base image** — the Dockerfile upgrades installed packages at build
  time. Rebuild the image on a schedule to pick up new security fixes.
- **Application fail2ban** — `app/ip_ban.py` bans a client IP for
  `LOGIN_BAN_DURATION_MINUTES` after `LOGIN_BAN_THRESHOLD` failed logins in the
  configured window. Banned IPs receive `429` with `Retry-After` on every
  route. Set `TRUST_PROXY_HEADERS=true` only behind a trusted proxy that sets
  `X-Forwarded-For`.
- **Security headers** — `app/security_headers.py` sends a strict CSP plus
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, and cross-origin headers on every response. Inline
  script/style was moved into static assets so the CSP needs no
  `unsafe-inline`.
- **Firewall-friendly defaults** — Compose binds Postgres and the app to
  loopback and drops all Linux capabilities from the app container.

For a Debian/Ubuntu VM (not needed on Cloud Run, where Google manages SSH,
patching, firewall, and TLS), provision the host with:

```bash
SSH_PUBLIC_KEY="$(cat ~/.ssh/id_ed25519.pub)" SSH_CIDR="203.0.113.0/24" sudo -E bash deploy/server-hardening.sh
```

That enables automatic security updates (`unattended-upgrades`), creates a
non-root app user, switches SSH to key-only authentication with root login
disabled, configures `fail2ban` for SSH, and enables `ufw` with only 22/80/443
open. Restrict `SSH_CIDR` to your own address range before running it.

### Let's Encrypt (VM / reverse proxy)

Cloud Run issues free managed TLS certificates automatically. On a VM with
nginx already configured for the domain:

```bash
sudo bash deploy/letsencrypt.sh traffic.example.com admin@traffic.example.com
```

The script requests the certificate, configures the nginx HTTPS redirect, and
enables `certbot.timer` for automatic renewal. Once HTTPS is live, set
`COOKIE_SECURE=true`, `HSTS_ENABLED=true`, and a production `APP_BASE_URL`.

## Deploy to Google Cloud Run

The Dockerfile listens on `$PORT` and runs Alembic before Uvicorn.
`cloudbuild.yaml` builds the image, pushes it, and deploys it:

```bash
gcloud services enable cloudbuild.googleapis.com run.googleapis.com secretmanager.googleapis.com
gcloud secrets create city-traffic-secret-key --data-file=-
gcloud secrets create city-traffic-database-url --data-file=-
gcloud secrets create city-traffic-admin-email --data-file=-
gcloud secrets create city-traffic-admin-password --data-file=-
gcloud secrets create city-traffic-admin-api-key --data-file=-
gcloud builds submit --config cloudbuild.yaml --substitutions=_APP_BASE_URL=https://your-url.a.run.app,_CORS_ORIGINS=https://your-url.a.run.app
```

Edit `_REGION`, `_SERVICE`, `_APP_BASE_URL`, and `_CORS_ORIGINS` in
`cloudbuild.yaml` as needed, and grant Cloud Build plus the Cloud Run runtime
service account access to the five secrets. Cloud Run terminates TLS, so the
deployment enables HSTS and proxy header trust there.

## Neon (serverless Postgres)

`psycopg[binary]` is installed, `app/database.py` tunes the pool for managed
serverless Postgres, and `app/config.py` normalizes `postgres://` /
`postgresql://` URLs to `postgresql+psycopg://`. Use the pooled connection
string from the Neon dashboard with TLS:

```powershell
DATABASE_URL=postgresql://USER:PASSWORD@ep-xyz-pooler.REGION.aws.neon.tech/neondb?sslmode=require
```

Store it as the `city-traffic-database-url` secret for Cloud Run, or place it
in `.env` for local development.

## API summary

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/signup` | — | Create account (JSON or form) |
| `POST` | `/auth/login` | — | Log in (JSON or form) |
| `POST` | `/auth/logout` | cookie | Clear session cookies |
| `POST` | `/auth/refresh` | refresh cookie/body | Rotate access/refresh tokens |
| `GET` | `/auth/me` | token | Current user |
| `GET` | `/api/traffic/live` | user | Routes with filters: `city`, `search`, `limit`, `offset` |
| `GET` | `/api/traffic/cities` | user | Searchable global cities |
| `GET` | `/api/traffic/options` | user | Route options, optionally by city |
| `GET` | `/api/traffic/route/{id}` | user | Single route status |
| `GET` | `/api/incidents` | user | Recent incidents |
| `POST` | `/api/incidents` | user | Report an incident |
| `GET` | `/api/mobile/config` | user | Mobile client capabilities |
| `GET` | `/api/mobile/cities` | user | Cities for native pickers |
| `GET` | `/api/mobile/sync` | user | Compact routes + incidents snapshot |
| `GET` | `/api/admin/stats` | admin | Back-office counters |
| `GET/POST` | `/api/admin/cities` | admin | List/add cities |
| `GET/POST/PATCH/DELETE` | `/api/admin/routes` | admin | Manage routes |
| `POST` | `/api/admin/traffic-updates` | admin | Publish a live traffic update |
| `GET/PATCH/DELETE` | `/api/admin/incidents` | admin | Moderate incidents |
| `GET/PATCH` | `/api/admin/users` | admin | Manage users and roles |
| `POST` | `/api/admin/simulate` | `X-Admin-Key` | Simulate one traffic update |
| `POST` | `/api/admin/simulate/session` | admin | Simulate from the admin UI |
| `WS` | `/ws/traffic` | token/cookie | Real-time traffic/incident feed with city subscribe |
| `GET` | `/health` | — | Health check (DB ping) |

Interactive API docs are available at `/docs` and `/redoc`.
