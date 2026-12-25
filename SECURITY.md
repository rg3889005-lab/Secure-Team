# Security Policy — Secure-Team 2.0

## Reporting a Vulnerability
Please report security vulnerabilities responsibly by contacting the repository maintainers via GitHub Security Advisories instead of opening public issues.

## Security Architecture Highlights
- **Authentication:** Short-lived JWT access tokens, HttpOnly refresh cookie rotation with reuse detection, active device session tracking & remote logout, brute-force account lockout, and RFC 6238 TOTP 2FA with bcrypt-hashed recovery codes.
- **Authorization:** Server-side multi-tenant organization membership verification + 9-role granular RBAC permission matrix + project/conversation isolation on both REST and Socket.IO.
- **Audit Logging:** Structured, secret-redacted logs with SHA-256 hash chaining (`prevHash` → `entryHash`). Note: hash chaining is **tamper-evident**, not tamper-proof against attackers with full database write access.
- **File Security:** Extension + MIME + magic-byte signature validation, canonical path traversal guard, `X-Content-Type-Options: nosniff`, sanitized `Content-Disposition`, SHA-256 digest, honest `scanStatus` (quarantined if scanning required but ClamAV unavailable), and soft-delete recycle bin.
- **CORS & Headers:** Strict origin allowlist, Helmet security headers, `X-Request-Id` correlation IDs, request body limits, and rate limiting.

## Known Limitations / Disabled Features
- **E2EE Double Ratchet:** Disabled pending integration of an independently audited protocol library.
- **Distributed Rate Limiting / Queues:** In-memory defaults are used when `REDIS_URL` is not configured.
- **Historical Credential Exposure:** Rotate the MongoDB Atlas database user password previously committed in `7059a73` (`backend/scripts/test-smtp-delivery.js`, fixed in working tree).
