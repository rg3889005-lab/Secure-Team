# Secure-Team 2.0 — Security Audit

> **Framework Reference:** OWASP Top 10 (2021) & OWASP ASVS v4.0  
> **Scope:** Local source-code review of `backend/` and `frontend/`. No intrusive scanning performed against external systems.

## Findings & Remediation Status

| ID | Severity | Vulnerability / Gap | Location | Remediation | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| SEC-01 | **Critical** | Hardcoded MongoDB Atlas URI with credentials in git history (`7059a73`) | `backend/scripts/test-smtp-delivery.js` | Removed fallback URI locally; **owner must rotate Atlas password** | Local fixed; rotation required |
| SEC-02 | **High** | Hardcoded fallback JWT secrets if env vars missing | `backend/src/utils/jwt.js` | Fail fast in `NODE_ENV=production` if secrets missing or < 32 chars; random ephemeral secret in dev/test only with warning | Fixing in Phase 2 |
| SEC-03 | **High** | Hardcoded default admin password auto-seeded & logged to stdout | `backend/src/config/database.js` | Read `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` from env in production; never log password | Fixing in Phase 2 |
| SEC-04 | **High** | Overly permissive CORS (`origin.endsWith('.vercel.app')`) allows arbitrary Vercel apps with `credentials: true` | `backend/src/app.js` | Restrict to explicit `ALLOWED_ORIGINS` / `FRONTEND_URL` allowlist (+ optional preview prefix env var) | Fixing in Phase 2 |
| SEC-05 | **High** | Socket.io `project:typing`, `project:stop_typing`, `project:read`, `dm:typing`, `dm:stop_typing`, `dm:read` lack membership/participant authorization | `backend/src/sockets/socketHandler.js` | Verify `socket.rooms` membership + DB membership/participant before broadcasting or mutating `readBy` | Fixing in Phase 3 |
| SEC-06 | **High** | File upload/download gaps: no magic-byte validation, header injection risk in `Content-Disposition`, missing `X-Content-Type-Options: nosniff`, no path traversal canonicalization, admin bypass on private project files | `backend/src/controllers/fileController.js` | Add magic-byte check, sanitize filename header, set `nosniff`, canonicalize path inside `UPLOAD_DIR`, enforce project membership | Fixing in Phase 3 |
| SEC-07 | **Medium** | Refresh token reuse detection does not log a security audit event; no per-device session tracking or remote logout | `backend/src/controllers/authController.js` | Add `UserSession` model, per-device revocation, logout-all, and `security:token_reuse_detected` audit logging | Fixing in Phase 2 |
| SEC-08 | **Medium** | No brute-force account lockout on repeated failed logins | `backend/src/controllers/authController.js` | Add `failedLoginAttempts` & `lockUntil` with safe exponential/fixed cooldown and audit logging | Fixing in Phase 2 |
| SEC-09 | **Medium** | No TOTP 2FA or recovery codes | `backend/src/models/User.js`, `authController.js` | Add RFC 6238 TOTP 2FA using Node `crypto` + bcrypt-hashed recovery codes + optional enforcement per org | Fixing in Phase 2 |
| SEC-10 | **Medium** | Audit logs lack tenant scope, correlation ID, and tamper-evident chaining | `backend/src/models/AuditLog.js`, `auditService.js` | Add `organization`, `correlationId`, `prevHash`, `entryHash`, `before`/`after`, and `/verify` integrity endpoint | Fixing in Phase 2 |
| SEC-11 | **Medium** | `express-rate-limit` uses in-memory store (not distributed) | `backend/src/app.js` | Document Redis distributed limiter requirement for multi-instance production; tighten `/api/auth` rate limit | Documented / hardened |
| SEC-12 | **Low** | No `X-Request-Id` correlation header on API responses | `backend/src/app.js` | Add correlation ID middleware | Fixing in Phase 2 |

## Important Security Notes
- **Tamper-evident != tamper-proof:** Hash-chained audit logs in MongoDB detect accidental or naive modification, deletion, or reordering of past records. An attacker with full database write privileges could recompute the entire chain unless periodic checkpoints are exported to immutable external storage.
- **E2EE status:** Full Signal-style Double Ratchet E2EE is **disabled / not claimed** until an audited library (`@signalapp/libsignal-client` or Matrix Olm/Megolm) is installed and independently reviewed. Do not claim plaintext is hidden from the server on standard chat rooms.
- **Malware scanning:** When `CLAMAV_HOST` is not configured, uploaded files record `scanStatus: 'pending_unscanned'` (or `'quarantined'` when `REQUIRE_MALWARE_SCAN=true`) instead of falsely reporting `'clean'`.
