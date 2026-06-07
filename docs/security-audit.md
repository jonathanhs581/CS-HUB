# CS-HUB Security Readiness Audit

Date: 2026-06-07

This audit uses selected defensive skills from `mukul975/Anthropic-Cybersecurity-Skills` as a checklist source, not as offensive automation. Scope is local repository review for managed pilot readiness.

## Executive Summary

CS-HUB is reasonably close for a managed pilot if the deployment stays single-tenant or tightly operated by the owner. The backend already has Clerk token verification, role guards, tenant-scoped queries in major routes, Helmet, CORS allowlists, rate limits, upload size/type checks, and private media download authorization.

It is not yet ready to be treated as a public self-serve multi-tenant SaaS. The main remaining risks are tenant isolation confidence, global uniqueness constraints, incomplete dependency/security tooling with Bun unavailable locally, and production log/header/container hardening.

## Skills Used

- `testing-api-security-with-owasp-top-10`
- `testing-api-authentication-weaknesses`
- `testing-api-for-broken-object-level-authorization`
- `testing-for-broken-access-control`
- `testing-jwt-token-security`
- `testing-cors-misconfiguration`
- `testing-websocket-api-security`
- `performing-security-headers-audit`
- `performing-web-application-vulnerability-triage`
- `detecting-aws-credential-exposure-with-trufflehog`
- `performing-container-image-hardening`

Note: Codex may need a restart to auto-discover newly installed skills, but this audit read the installed skill files directly as checklists.

## Findings

| Severity | Status | Area | Finding | Evidence | Recommendation |
|---|---|---|---|---|---|
| High | Open | Tenant isolation | Multi-tenant readiness is still not fully proven by socket-event and cross-tenant integration tests. | `docs/productization-engine-plan.md` still calls out socket event path isolation and cross-tenant tests before external tenants; `server/index.ts` validates tenant on `send-message`; socket rooms are tenant/user scoped in `server/utils/socketRoomManager.ts`. | Before onboarding external tenants, add automated cross-tenant tests for HTTP reads/writes and Socket.IO events. Include negative tests where user A attempts session/contact/media/socket access for tenant B. |
| High | Open | Data model | Some constraints are still global, which can block or leak patterns across tenants in a public SaaS model. | `server/prisma/schema.prisma`: `Contact.ticketNumber @unique`, `User.email @unique`, `CannedResponse.shortcut @unique`; same risks already documented in `docs/productization-audit-matrix.md`. | For managed pilot, accept temporarily. Before self-serve multi-tenant, move `CannedResponse.shortcut` to tenant-scoped uniqueness and decide whether ticket numbers become tenant-prefixed or tenant-scoped. |
| Medium | Open | Dependency audit | `npm audit` cannot audit `server` or `client-next` because those packages use `bun.lock` and have no npm lockfile. Local `bun` is also missing, so `bun audit`/`bun test` cannot run here. | `bun --version` failed; `npm audit --omit=dev` in both subprojects failed with `ENOLOCK`; root audit passed but only covers root `package-lock.json`. | Install Bun locally/CI, run Bun-native dependency audit if available, or add an agreed audit tool that supports `bun.lock` such as OSV/Trivy/Snyk. Make it part of pre-production CI. |
| Medium | Fixed | Production logging | Auth failure logging no longer uses `req.originalUrl`, avoiding accidental query string logging. Global crash logging still stores stack traces to `crash.log`. | `server/middleware/authMiddleware.ts` logs auth failures with method and sanitized path; `server/index.ts` writes crash logs. | Keep crash logs out of images and source, and ensure Railway logs do not include tokens, cookies, request bodies, DB URLs, or service-role keys. |
| Medium | Fixed | Frontend security headers | Frontend deployment config now defines browser security headers and a report-only CSP. | `client-next/vercel.json` keeps the SPA rewrite and adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control`, and `Content-Security-Policy-Report-Only`. | Monitor CSP reports during pilot, then tighten into an enforcing CSP after Clerk/Sentry/API/WebSocket behavior is confirmed. |
| Medium | Fixed | Container hardening | Backend Docker image now runs as a non-root user. | `server/Dockerfile` sets ownership for `/app` and switches to `USER bun`; `.dockerignore` correctly excludes `.env`, logs, and auth sessions. | Scan the final image before Railway production and consider a smaller multi-stage image later. |
| Low | Open | Secret scanning | No dedicated secret scanner (`trufflehog`/`gitleaks`) is installed locally. A metadata-only scan of tracked files found references to secret variable names but did not expose committed secret values. | `Get-Command trufflehog,gitleaks` found no tools; tracked-file pattern scan only found docs/examples/config references. | Add a real secret scan to CI and run once locally before production. Keep `.env`, `.env.*`, `auth_sessions`, logs, and crash logs ignored. |
| Low | Accepted | API hardening | Baseline API controls are present. | `server/index.ts` uses Helmet, CORS allowlist, `express.json({ limit: '1mb' })`, global API rate limit, user-management limiter, upload limiter; route files consistently use `authMiddleware` and role guards. | Keep as baseline. Add regression tests for unauthorized, forbidden, and tenant-mismatch cases. |
| Low | Accepted | Upload/media access | Upload and media download controls are stronger than a default implementation. | `server/routes/sessions.routes.ts` uses file size limit, MIME/extension matching, filename length checks, contact access checks; `server/routes/media.routes.ts` validates storage key and enforces tenant/agent assignment before download. | Keep current controls. Add tests for invalid MIME, oversized file, path traversal filename, and agent downloading unassigned media. |

## Check Results

| Check | Result | Notes |
|---|---:|---|
| `npm run typecheck` in `server` | Pass | Fallback used because Bun is not available locally. |
| `npm run typecheck` in `client-next` | Pass | TypeScript build mode passed. |
| `npm run build` in `client-next` | Pass | Production Vite build completed. |
| `npm run test:tenant` in `server` | Blocked | Script calls `bun test`; Bun is not installed in local PATH. |
| `npm audit --omit=dev` in repo root | Pass | Found 0 vulnerabilities, but root package has very limited dependencies. |
| `npm audit --omit=dev` in `server` and `client-next` | Blocked | No npm lockfile in those subprojects. |
| Secret scanner availability | Blocked | `trufflehog` and `gitleaks` are not installed. |
| Metadata-only tracked secret reference scan | Pass with caveat | Found secret variable names in docs/config/examples only; did not print secret values. |

## Production Recommendation

For a managed pilot, proceed only after environment variables are set strictly in Railway/Vercel and at least the logging/header/container hardening items are addressed or accepted as temporary risk.

For public multi-tenant production, do not proceed until cross-tenant HTTP and Socket.IO tests pass, global uniqueness constraints are intentionally resolved, and dependency/secret scanning is automated in CI.
