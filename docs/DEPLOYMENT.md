# Secure-Team 2.0 — Deployment Guide

## Hosting Topology (Free-Tier Compatible)
- **Frontend:** Vercel (`https://secure-team.vercel.app`) — root directory `frontend/`
- **Backend:** Render Web Service — root directory `backend/`, start command `npm start`
- **Database:** MongoDB Atlas
- **Email on Render Free:** Gmail API over HTTPS (port 443) — Render Free blocks outbound SMTP ports 25, 465, and 587.

## Mandatory Production Environment Variables (Render Backend)
```env
NODE_ENV=production
MONGODB_URI=<rotated-atlas-uri>
FRONTEND_URL=https://secure-team.vercel.app
ALLOWED_ORIGINS=https://secure-team.vercel.app
JWT_ACCESS_SECRET=<64-char-random-hex>
JWT_REFRESH_SECRET=<different-64-char-random-hex>
INITIAL_ADMIN_EMAIL=<your-admin-email>
INITIAL_ADMIN_PASSWORD=<strong-unique-password>
```

## Optional Integrations
- **Email (Gmail API on Render Free):** `EMAIL_PROVIDER=gmail_api`, `GMAIL_API_CLIENT_ID`, `GMAIL_API_CLIENT_SECRET`, `GMAIL_API_REFRESH_TOKEN`, `GMAIL_API_USER`, `EMAIL_FROM`.
- **AI Copilot:** `GEMINI_API_KEY` (or `OPENAI_API_KEY` or `OLLAMA_URL`).
- **Redis / ClamAV / LiveKit / S3:** See `backend/.env.example`.

## Post-Deploy Migration
Run once against production MongoDB (safe & idempotent — never deletes data):
```bash
node backend/scripts/migrate-to-multitenant.js
```

## Health & Monitoring Endpoints
- Liveness: `GET /health`
- Readiness: `GET /ready`
- OpenAPI 3.0.3 Spec: `GET /api/docs/openapi.json`

## Free-Tier Limitations
- Render Free Web Services sleep after inactivity (cold start delay on first request) and have ephemeral local disks — configure S3/R2 for persistent file storage in production.
- In-memory rate limiting resets on restart until `REDIS_URL` is configured.
