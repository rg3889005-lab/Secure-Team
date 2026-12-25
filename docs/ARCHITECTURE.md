# Secure-Team 2.0 — System Architecture

```mermaid
flowchart TD
  Client["React 19 + Vite PWA (Vercel)"] -->|HTTPS REST /api & /api/v1| API["Express 5 API (Render / Node LTS)"]
  Client -->|WSS + JWT Auth| WS["Socket.io Server (Authorized Rooms)"]
  API --> AuthMW["JWT + Session + CSRF + CorrelationId Middleware"]
  AuthMW --> TenantMW["Tenant Context + Granular RBAC Middleware"]
  TenantMW --> Services["Services: Auth, 2FA, AuditChain, SecurityRisk, Email, AI, Search"]
  Services --> Mongo["MongoDB Atlas (Tenant-Scoped Collections + Indexes)"]
  Services -.->|Optional| Redis["Redis (Socket.io Adapter / Rate Limit / Queues)"]
  Services -.->|HTTPS Port 443| GmailAPI["Gmail API / SMTP"]
  Services -.->|Optional| AI["AI Provider: Gemini / OpenAI / Ollama"]
  Services -.->|Optional| ClamAV["ClamAV Malware Scanner"]
  Services -.->|Optional| S3["S3 / Cloudflare R2 Object Storage"]
```

## Key Architectural Principles
1. **Modular Monolith:** Clean separation between routes, controllers, middleware, services, and Mongoose models — zero unnecessary microservice overhead for free-tier deployment.
2. **Strict Tenant Isolation:** Organizations (`Organization` + `OrganizationMember`) own scoped resources (`Project`, `Task`, `File`, `AuditLog`, `SecurityIncident`). Server middleware always validates membership and granular permissions before database access.
3. **Backward Compatibility:** Existing single-tenant records remain accessible and are seamlessly migrated into a default organization by `backend/scripts/migrate-to-multitenant.js` without data loss. Existing `/api/*` paths remain mounted alongside `/api/v1/*`.
4. **Honest Degraded Mode:** Optional infrastructure (SMTP/Gmail API, AI providers, Redis, ClamAV, LiveKit, S3) uses explicit status reporting and feature flags — never fake success or silent insecure fallback.
5. **Dual-Layer Real-Time Security:** Every Socket.io connection authenticates via JWT access token, and every room join, message send, typing broadcast, and read receipt verifies active room membership or conversation participation.
6. **Tamper-Evident Audit Trail:** Audit entries chain via SHA-256 (`prevHash` → `entryHash`) scoped globally/per-org with correlation IDs and sanitized metadata (never secrets).
