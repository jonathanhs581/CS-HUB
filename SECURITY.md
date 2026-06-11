# Security Policy

## Supported Scope

This repository is maintained for CS-HUB development and managed pilot usage. Public self-serve multi-tenant production should be treated as a separate release milestone and should pass dedicated isolation, dependency, and secret-scanning checks before launch.

## Reporting a Vulnerability

Please do not open a public issue for security vulnerabilities.

If you find a security issue, contact the maintainer privately with:

- A short description of the issue.
- Affected route, component, or deployment surface.
- Reproduction steps using non-destructive proof of concept.
- Impact and suggested mitigation, if known.

The maintainer will triage reports based on severity and exploitability.

## Secret Handling

- Never commit `.env`, database dumps, WhatsApp auth sessions, crash logs, private keys, or production credentials.
- Backend-only secrets include `DATABASE_URL`, `DIRECT_URL`, `CLERK_SECRET_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- Frontend variables must only contain publishable keys or public URLs.
- Rotate any credential that was accidentally committed, pasted into an issue, shared in logs, or exposed in a public build.

## Public Disclosure

Please allow time for a fix and deployment before public disclosure. Coordinated disclosure helps protect users and pilot customers.
