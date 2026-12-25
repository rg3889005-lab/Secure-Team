# Contributing to Secure-Team 2.0

1. Create a feature branch off `main` (e.g., `feature/your-feature`).
2. Never commit `.env`, secrets, private keys, `node_modules/`, or `backend/uploads/`.
3. Follow OWASP guidelines: enforce authentication, tenant membership, and RBAC on the server for every new route and Socket.IO event.
4. Keep unit/integration/security tests passing before opening a Pull Request:
   - `npm --prefix frontend run lint`
   - `npm --prefix frontend run build`
   - `node backend/scripts/test-multi-project-security.js`
5. Use Conventional Commits (`feat:`, `fix:`, `security:`, `docs:`, `test:`, `ci:`).
