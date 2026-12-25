# Secure-Team 2.0

An enterprise-grade, multi-tenant, security-first collaboration workspace built with React 19, Vite, Node.js, Express, MongoDB, and Socket.IO.

> **Branch & Deployment Status:** Active upgrade lives on `feature/secure-team-2.0` (PR [#1](https://github.com/rg3889005-lab/Secure-Team/pull/1)). Production frontend is hosted on Vercel ([https://secure-team.vercel.app/](https://secure-team.vercel.app/)) and the backend API on Render Free ([https://secure-team.onrender.com](https://secure-team.onrender.com)). **Do not merge into `main` or run the production multi-tenant migration until approved and a fresh backup is confirmed.**

---

## Feature Status Matrix

Every feature is classified strictly against the actual source code and automated test results — no placeholder claims.

| Category | Feature | Status | Details / Requirements |
| :--- | :--- | :--- | :--- |
| **Multi-Tenancy & RBAC** | Organizations, workspace switcher, org invitations, ownership transfer | Implemented & Tested | `Organization`, `OrganizationMember` (unique index verified), `OrganizationInvitation`, `Role` models + `/organizations` UI |
| **Multi-Tenancy & RBAC** | Granular 9-role RBAC matrix & permission overrides | Implemented & Tested | `backend/src/config/permissions.js`, `middleware/rbac.js`, optional IP allowlisting |
| **Multi-Tenancy & RBAC** | Backward-compatible multi-tenant migration script | Implemented & Tested | `backend/scripts/migrate-to-multitenant.js` (`--dry-run` + `--confirm-production` guards; 2x isolated DB idempotency passed) |
| **Auth & Security** | Fail-fast prod JWT secrets, refresh token rotation, reuse detection | Implemented & Tested | `UserSession` device tracking, remote revoke, logout-all, HttpOnly cookie |
| **Auth & Security** | Account lockout, login history & explainable risk scoring | Implemented & Tested | `LoginEvent`, `riskService.js` transparent scoring rules |
| **Auth & Security** | RFC 6238 TOTP 2FA + bcrypt single-use recovery codes | Implemented & Tested | Setup/verify/disable in `Profile.jsx`, 2FA challenge in `Login.jsx` |
| **Auth & Security** | Google & Facebook OAuth login | Implemented (External Config Required) | Requires valid `GOOGLE_CLIENT_ID` / `FACEBOOK_APP_ID` |
| **Auth & Security** | WebAuthn Passkeys & Enterprise SSO (OIDC/SAML) | Blocked by External Infra / Packages | Requires extra libraries and external IdP credentials |
| **Security & Audit** | Tamper-evident SHA-256 hash-chained `AuditLog` + verify + CSV export | Implemented & Tested | `auditService.js`, secret redaction; tamper-evident (not automatically tamper-proof) |
| **Security & Audit** | Security Center & Incident Management | Implemented & Tested | `/admin/security` (`SecurityCenter.jsx`, `SecurityIncident` model) |
| **Projects & Tasks** | Private/public projects, strict member-only isolation | Implemented & Tested | 10/10 isolation, IDOR, invite expiry/reuse & removed-member 403 tests pass |
| **Projects & Tasks** | Kanban drag-and-drop, List view, Timeline/Gantt view | Implemented & Tested | Native HTML5 drag-and-drop + due-date Timeline/Gantt in `Tasks.jsx` |
| **Projects & Tasks** | Subtasks, sprint labels, recurrence & time tracking | Implemented & Tested | Persisted in `Task` model & tested via `PATCH /api/tasks/:taskId` |
| **Messaging** | Direct Messages & Project Room Chat (Socket.IO) | Implemented & Tested | Membership-checked rooms, typing/read hardening, `ProjectMessage` react/pin/edit APIs |
| **Messaging** | End-to-End Encrypted Messaging (Double Ratchet) | Blocked by Security Review | Safety-locked (`FEATURE_E2EE=false`) pending audited E2EE library |
| **Collaboration** | Markdown Documents with auto version history & restore | Implemented & Tested | `/documents` (retains up to 30 snapshots, author/project-member 403 isolation) |
| **Collaboration** | Real-time CRDT Co-editing (Tiptap + Yjs) | Partially Implemented | Standalone Markdown editor & persistence live; Yjs WebSocket sync optional |
| **Collaboration** | Whiteboard (HTML5 touch/desktop canvas + PNG export) | Implemented & Tested | `/whiteboard` (pen, box, line, undo, MongoDB save, 403 isolation) |
| **Collaboration** | Excalidraw Collaborative Whiteboard Sync | Partially Implemented | Built-in canvas live; `@excalidraw/excalidraw` sync optional |
| **Meetings** | Meeting Scheduler, Room Codes, Notes & Local WebRTC Preview | Implemented & Tested | `/meetings` (host-only status changes, local `getUserMedia` camera/mic preview) |
| **Meetings** | Multi-user Remote Video/Audio SFU (LiveKit / TURN) | Blocked by External Infra | Requires `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (reported honestly) |
| **Files & Search** | Hardened File Uploads (magic-byte check, SHA-256, `nosniff`, trash/restore) | Implemented & Tested | Canonical path guard, non-member 403, soft-delete recycle bin |
| **Files & Search** | Cloud S3/R2 Storage & ClamAV Malware Scanning | Blocked by External Infra | Optional env vars (`STORAGE_PROVIDER`, `CLAMAV_HOST`) |
| **Files & Search** | Permission-Aware Global Search (`Ctrl+K` Command Palette) | Implemented & Tested | `/api/v1/search` across users, projects, tasks, docs, files, messages |
| **AI Copilot** | Permission-Grounded AI Copilot (Gemini / OpenAI / Ollama) | Implemented (External Config Required) | Prompt-injection guardrails & RBAC context filtering; requires 1 provider key |
| **Invitations** | Email Invitations (Gmail SMTP + Gmail API HTTPS) + In-App Fallback | Implemented & Tested | Shareable 48h link + in-app alert work even when email provider isn't configured |
| **Performance & PWA** | Route-based code splitting & Safe PWA Service Worker | Implemented & Tested | Main JS reduced 1,117 kB → 441.81 kB (`139.31 kB` gzip); static app-shell SW only |
| **Enterprise Extras** | Redis / BullMQ Queues, Visual Workflows (React Flow) | Blocked by External Infra / Packages | Requires `REDIS_URL` and workflow packages |
| **Enterprise Extras** | SaaS Billing Webhooks (Stripe/Razorpay test mode) | Partially Implemented | Plan entitlements modeled on `Organization.subscription`; webhook keys required |
| **Enterprise Extras** | GitHub & Calendar OAuth Integrations | Blocked by External Infra | Requires external OAuth apps & webhook secrets |
| **DevOps & Docs** | OpenAPI 3.0.3, `/ready`, `/api/v1`, Docker Compose, GitHub Actions CI | Implemented & Tested | CI Run #3 green (`frontend` + `backend-audit`); EJSON backup/restore verified |

---

## Architecture Overview

```mermaid
flowchart LR
  Client["React 19 + Vite PWA\n(Vercel)"] -->|HTTPS REST /api/v1| API["Express.js API\n(Render / Docker)"]
  Client <-->|WSS Socket.IO| API
  API --> DB[("MongoDB Atlas\nMulti-Tenant + Audit Chain")]
  API -.->|Optional HTTPS| Gmail["Gmail API / SMTP"]
  API -.->|Optional| AI["Gemini / OpenAI / Ollama"]
  API -.->|Optional| Redis["Redis / BullMQ"]
  API -.->|Optional| LiveKit["LiveKit SFU"]
```

---

## Technology Stack

### Backend
- Node.js 24, Express.js, MongoDB + Mongoose ODM
- Socket.IO (authenticated, membership-verified rooms)
- Security: Helmet, express-rate-limit, strict CORS allowlist, bcryptjs, JWT (`jsonwebtoken`) with HttpOnly cookies, RFC 6238 TOTP (`crypto`), Zod / express-validator
- Storage & Email: Multer (magic-byte verified), Nodemailer (Gmail SMTP) + Gmail API over HTTPS (Render Free compatible)
- API & Observability: `/api/v1` versioning, `/health`, `/ready`, `/api/docs/openapi.json`, `X-Request-Id`

### Frontend
- React 19, Vite 8 (route-based `React.lazy` + `Suspense`), React Router v7
- Lucide React, Recharts, React Hook Form, Context API, Socket.IO Client, React Hot Toast, Axios
- Responsive Android/mobile & desktop UI with dark/light modes and safe app-shell-only PWA Service Worker (`frontend/public/sw.js`)

---

## Project Structure

```text
Secure-Team/
├── .github/workflows/ci.yml        # Automated frontend lint/build & backend audit CI
├── docker-compose.yml              # Local full-stack Docker orchestration
├── backend/
│   ├── scripts/
│   │   ├── backup-db.js            # Type-preserving BSON EJSON backup
│   │   ├── restore-db.js           # Verified EJSON restore utility
│   │   ├── migrate-to-multitenant.js # Idempotent migration (--dry-run / --confirm-production)
│   │   ├── test-secure-team-2.js   # 15-test Secure-Team 2.0 integration & security suite
│   │   ├── test-multi-project-security.js # 10-test isolation & IDOR suite
│   │   └── test-smtp-delivery.js   # 10-test email transport & error handling suite
│   └── src/
│       ├── config/                 # Database, email, permissions (9-role RBAC matrix)
│       ├── controllers/            # Auth, org, security, project, task, doc, whiteboard, meeting, AI, search, file, admin
│       ├── docs/openapi.js         # OpenAPI 3.0.3 spec
│       ├── middleware/             # Auth, RBAC (+ IP allowlist), error handling
│       ├── models/                 # Mongoose schemas (incl. Document, Whiteboard, Meeting, Organization, UserSession, LoginEvent, SecurityIncident)
│       ├── routes/                 # Express routes mounted on /api and /api/v1
│       ├── services/               # Hash-chained auditService, riskService, emailService, aiService, notificationService
│       ├── sockets/                # Hardened Socket.IO handlers
│       └── utils/                  # JWT, TOTP 2FA, device parsing
├── frontend/
│   ├── public/                     # manifest.webmanifest, safe sw.js, sitemap.xml, robots.txt
│   └── src/
│       ├── components/             # Layout, Sidebar, Header, CommandPalette (Ctrl+K), modals
│       ├── contexts/               # Auth, Socket, Theme contexts
│       ├── pages/
│       │   ├── admin/              # AdminDashboard, SecurityCenter, UserManagement, AuditLogs, AdminAnalytics, Broadcasts
│       │   ├── auth/               # Login (with 2FA challenge), Register, VerifyEmail, Forgot/Reset Password
│       │   ├── public/             # LandingPage, PrivacyPolicy, TermsOfService
│       │   └── user/               # Dashboard, Organizations, Projects, ProjectWorkspace, ProjectInvitations, Tasks (Kanban/List/Gantt), Documents, Whiteboard, Meetings, DirectMessages, Files, AICopilot, EnterpriseModules, Profile
│       ├── routes/                 # Lazy-loaded AppRoutes, ProtectedRoute, AdminRoute
│       └── services/               # Axios API client & typed service modules
└── docs/                           # PROJECT_AUDIT, SECURITY_AUDIT, ARCHITECTURE, IMPLEMENTATION_PLAN, FEATURE_TRACKER, DEPLOYMENT, THREAT_MODEL
```

---

## Local Setup

```bash
git clone https://github.com/rg3889005-lab/Secure-Team.git
cd Secure-Team

# Backend
cd backend
npm install
cp .env.example .env   # Fill in MONGODB_URI and 64-char random JWT secrets
npm run dev

# Frontend (new terminal)
cd ../frontend
npm install
cp .env.example .env   # Set VITE_API_URL & VITE_SOCKET_URL
npm run dev
```

---

## Environment Variables

See [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example) for the complete annotated templates.

**Required on Backend (Production):**
- `NODE_ENV=production`, `MONGODB_URI`
- `JWT_ACCESS_SECRET` (>= 32 chars, unique) and `JWT_REFRESH_SECRET` (>= 32 chars, different)
- `FRONTEND_URL=https://secure-team.vercel.app`, `ALLOWED_ORIGINS=https://secure-team.vercel.app`
- `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` (strong unique password; never hardcoded)

**Email Delivery (Gmail API HTTPS recommended for Render Free):**
Render Free blocks outbound SMTP ports 25, 465, and 587. Use HTTPS port 443 via Gmail API:
```env
EMAIL_PROVIDER=gmail_api
GMAIL_API_CLIENT_ID=...
GMAIL_API_CLIENT_SECRET=...
GMAIL_API_REFRESH_TOKEN=...
GMAIL_API_USER=your_email@gmail.com
EMAIL_FROM="Secure-Team Workspace" <your_email@gmail.com>
```
*(Even without email configured, project invitations create in-app notifications and return shareable 48-hour links.)*

**Optional Integrations:**
- AI Copilot: `AI_PROVIDER` + `GEMINI_API_KEY` or `OPENAI_API_KEY` or `OLLAMA_URL`
- Scaling / Queues: `REDIS_URL`
- Remote Video SFU: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- Storage / AV: `STORAGE_PROVIDER`, `S3_*`, `CLAMAV_HOST`, `CLAMAV_PORT`
- Billing (test mode): `STRIPE_SECRET_KEY` / `RAZORPAY_KEY_ID`

**Frontend (never put secrets in `VITE_*`!):**
- `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_FACEBOOK_APP_ID`

---

## Security Architecture

- **Tenant & Project Isolation:** Every private query, Socket.IO room join, file download, document, whiteboard, meeting, and search query enforces server-side membership checks and returns HTTP `403` to unauthorized users.
- **Fail-Fast Secrets:** Production startup throws if JWT secrets are missing or `< 32` characters.
- **Session Hardening:** Short-lived access tokens (`15m`), rotated HttpOnly refresh tokens (`7d`), reuse detection, active device list, remote revocation, and automatic revocation on logout, password reset/change, and account suspension.
- **Tamper-Evident Audit Chain:** SHA-256 hash chaining (`prevHash -> hash`) with secret redaction and integrity verification (`/api/security/audit/verify`). Note: tamper-evident logs help detect alterations but are not automatically immutable without external WORM storage.
- **File Protection:** Magic-byte validation, SHA-256 digest, canonical path guard, `X-Content-Type-Options: nosniff`, safe `Content-Disposition`, and soft-delete recycle bin.
- **Safe PWA Caching:** `sw.js` caches static app shell assets only — never `/api/*` responses, messages, files, or tokens.

---

## Backup, Restore & Database Migration

```bash
# 1. Create a type-preserving BSON EJSON backup (outside Git!)
node backend/scripts/backup-db.js

# 2. Verify restore into an isolated database
node backend/scripts/restore-db.js <backup-file.ejson.json> secure_team_restore_test

# 3. Preview multi-tenant migration safely (read-only)
node backend/scripts/migrate-to-multitenant.js --dry-run

# 4. ONLY AFTER BACKUP & APPROVAL: run production migration
node backend/scripts/migrate-to-multitenant.js --confirm-production
```

---

## Verified Test & Build Results

- `backend/scripts/test-secure-team-2.js`: **15 / 15 passed** (TOTP, recovery codes, 9-role RBAC, risk scoring, device parsing, audit redaction/CSV, `/health`, `/ready`, OpenAPI, strict CORS, Org uniqueness, 401 checks, Documents versioning/restore/403, Whiteboards save/403, Meetings schedule/host-only/flag, Tasks subtasks/sprint/time log, Project message react/pin/edit/403)
- `backend/scripts/test-multi-project-security.js`: **10 / 10 passed** (cross-project isolation, IDOR, file 403, Socket.IO room denial, DM isolation, leader-only invites, token expiry/reuse, removed-member 403)
- `backend/scripts/test-smtp-delivery.js`: **10 / 10 passed** (verified previously)
- `npm --prefix frontend run lint` (`oxlint`): **0 errors** (132 warnings)
- `npm --prefix frontend run build` (`vite build`): **Passed in 1.04s** (main chunk `441.81 kB` / `139.31 kB` gzip; 0 chunk-size warnings)
- `npm audit`: **0 backend vulnerabilities, 0 frontend vulnerabilities**
- EJSON Backup & Isolated Restore: **19 collections, 165 docs, 74 indexes** restored with exact `ObjectId` and `Date` types

---

## Known Limitations & Pending Manual Actions

1. **Render Backend Credentials:** Live Render service currently needs the rotated `MONGODB_URI` (plus `ALLOWED_ORIGINS`, `INITIAL_ADMIN_PASSWORD`, and `GMAIL_API_*` keys) updated in the Render dashboard.
2. **GitHub Secret Scanning Alert `#1`:** Historical commit `7059a73` exposed an old Atlas URI; the secret has been removed from `feature/secure-team-2.0` and the Atlas password rotated. Close alert `#1` in the GitHub Security tab.
3. **Optional External Infrastructure:** Remote multi-user LiveKit calls, Redis/BullMQ queues, AI provider API keys, ClamAV malware scanning, S3/R2 storage, and billing webhooks require external credentials/services.
4. **Lint Warnings:** `oxlint` reports 0 errors and 132 React/unused-import style warnings.
5. **PR `#1` & Production Migration:** Awaiting explicit owner approval before merging `feature/secure-team-2.0` into `main` or executing the production migration.

---

## License

ISC License
