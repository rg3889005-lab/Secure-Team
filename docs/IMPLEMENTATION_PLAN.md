# Secure-Team 2.0 — Implementation Plan

This plan sequences all upgrades by dependency order and respects environment constraints (zero un-installed npm dependencies, zero fake functionality, full backward compatibility).

## Branch & Git Workflow
Because `run_command` cannot find `powershell` in this environment, create and push the upgrade branch locally once terminal access is restored:
```powershell
git checkout -b feature/secure-team-2.0
git status
```

## Phased Delivery Schedule

| Phase | Scope | Current Status |
| :--- | :--- | :--- |
| **Phase 0** | Repository audit, security audit, architecture, implementation plan, feature tracker | Done (docs written; baseline CLI tests pending) |
| **Phase 1** | Multi-tenant `Organization` & `OrganizationMember`, `Role` & permission matrix, RBAC middleware, backward-compatible migration script | Implementing |
| **Phase 2** | Auth hardening (fail-fast prod JWT secrets, refresh reuse audit logging, lockout, `UserSession` device management, `LoginEvent` history, TOTP 2FA + hashed recovery codes), tamper-evident hash-chained `AuditLog`, Security Center backend + UI | Implementing |
| **Phase 3** | Socket.io authorization hardening (typing/read room checks), File Management security hardening (magic bytes, path traversal guard, safe headers, quarantine status, recycle bin/restore) | Implementing |
| **Phase 4** | Enhanced Project/Task endpoints, Kanban board drag-and-drop & task priority/status views (using native HTML5 DnD, zero extra deps) | Planned / Incremental |
| **Phase 5** | Collaborative docs, whiteboards, and LiveKit/WebRTC meetings | Blocked on extra npm packages & TURN/LiveKit infrastructure (honest setup-required UI/env docs) |
| **Phase 6** | Global permission-aware Search API + `Ctrl+K` Command Palette; AI Copilot backend service supporting Gemini / OpenAI / Ollama via native `fetch` with strict permission filtering & prompt-injection guardrails | Implementing (Search + AI Copilot adapter) |
| **Phase 7** | Webhook/automation rule model + engine scaffold (safe execution, loop guard); Notification preferences | Planned / Incremental |
| **Phase 8** | SaaS plan/entitlements model & usage tracking (no live payment charges without credentials) | Planned / Incremental |
| **Phase 9** | Enterprise Sidebar redesign, Workspace Switcher, Security Center page, Organization Management page, 2FA/Session Management in Profile, `Ctrl+K` Command Palette | Implementing |
| **Phase 10** | OpenAPI 3.0 spec (`/api/docs/openapi.json`), `/ready` readiness endpoint, `/api/v1` API versioning, Docker/Compose/CI configs, `.env.example` updates, `CHANGELOG.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/THREAT_MODEL.md`, `docs/DEPLOYMENT.md` | Implementing |

## Local Verification Commands (Run When Terminal Is Available)
```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
node backend/scripts/migrate-to-multitenant.js
node backend/scripts/test-multi-project-security.js
node backend/scripts/test-smtp-delivery.js
```
