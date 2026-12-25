# Changelog

## [2.0.0] — 2026-12-25 (In Working Tree — Pending Local Build/Test & Push)

### Added
- **Multi-Tenant Organizations & RBAC:** `Organization`, `OrganizationMember`, `OrganizationInvitation`, `Role` models, 9-role granular permission matrix (`config/permissions.js`), tenant-isolation & IP-allowlist middleware (`middleware/rbac.js`), org API routes, `Organizations.jsx` UI, and idempotent migration script (`backend/scripts/migrate-to-multitenant.js`).
- **Authentication Hardening:** Fail-fast production JWT secret enforcement, `UserSession` device tracking, remote session revocation, logout-all devices, `LoginEvent` history, rule-based suspicious login risk scoring (`riskService.js`), brute-force account lockout, RFC 6238 TOTP 2FA (`utils/totp.js`) with bcrypt-hashed recovery codes, and 2FA UI in `Login.jsx` & `Profile.jsx`.
- **Enterprise Security Center:** `SecurityIncident` model, real-data metrics dashboard (`SecurityCenter.jsx`), configuration posture checks, incident tracking, tamper-evident SHA-256 hash-chained `AuditLog` verification, and CSV export.
- **Global Search & Command Palette:** Permission-aware `/api/search` endpoint and `Ctrl+K` / `Cmd+K` `CommandPalette.jsx`.
- **Secure-Team AI Copilot:** Configurable Gemini / OpenAI / Ollama adapter (`/api/ai`) with strict RBAC grounding, prompt-injection delimiters, and honest unconfigured UI (`AICopilot.jsx`).
- **In-App Invitations & Shareable Link Fallback:** Project and organization invitations work without email configured via in-app Socket.IO notifications and one-time copyable 48h links (never claiming email was sent).
- **API & DevOps:** `/api/v1` versioned route alias, `/ready` readiness endpoint, OpenAPI 3.0.3 spec at `/api/docs/openapi.json`, `X-Request-Id` correlation headers, `docker-compose.yml`, `.github/workflows/ci.yml`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/*.md`.

### Security Fixes
- Removed hardcoded MongoDB Atlas fallback URI from `backend/scripts/test-smtp-delivery.js`.
- Removed hardcoded JWT fallback secrets in production (`utils/jwt.js`).
- Stopped auto-seeding/logging hardcoded default admin password in production (`config/database.js`).
- Tightened production CORS allowlist (`app.js`).
- Added missing room membership / participant checks on Socket.io typing and read-receipt events (`socketHandler.js`).
- Added magic-byte signature validation, header sanitization, `nosniff`, canonical path traversal guard, SHA-256 digest, honest `scanStatus`, and recycle bin/restore (`fileController.js`).
