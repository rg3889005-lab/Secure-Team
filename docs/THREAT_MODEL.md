# Secure-Team 2.0 — Threat Model (STRIDE Summary)

| Threat | Example Vector | Mitigation Implemented | Residual Risk |
| :--- | :--- | :--- | :--- |
| **Spoofing** | Stolen password / credential stuffing | Bcrypt(12), failed-login lockout, TOTP 2FA + hashed recovery codes, refresh rotation & reuse detection | Encourage 2FA for all admins |
| **Tampering** | Editing/deleting audit log rows | SHA-256 hash chain (`prevHash` → `entryHash`), `/api/security/audit/verify` | Full DB admin could rewrite chain; export checkpoints externally |
| **Repudiation** | Disputing admin action | Structured `AuditLog` with actor, IP, UA, correlationId, before/after | Store logs off-box for compliance |
| **Info Disclosure** | Cross-tenant IDOR, malicious Socket.IO join/typing | `resolveTenant` + RBAC middleware, project/conversation DB checks on REST & Socket.IO, strict CORS | Verify every future route includes middleware |
| **Denial of Service** | Flooded login / API requests | `express-rate-limit` on `/api` and `/api/auth`, 1MB body limit, 10MB file limit | Add Redis store for multi-instance limits |
| **Elevation of Privilege** | Manipulating role or org owner in payload | Server-side role allowlists, explicit ownership transfer endpoint, no admin auto-assignment on register | Review custom role permissions carefully |
| **Malicious Upload** | Disguised `.exe`/`.html` uploaded as `.png`/`.txt` | Extension + MIME + magic-byte validation, canonical upload path check, `nosniff`, safe `Content-Disposition`, ClamAV/quarantine flag | Enable ClamAV in production for malware scanning |
| **Prompt Injection (AI)** | Malicious task text instructing AI to leak secrets | `<UNTRUSTED_WORKSPACE_DATA>` delimiters, strict RBAC context filtering, audit logging | External LLM responses still require human review |
