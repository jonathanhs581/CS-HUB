# CS-HUB Browser QA Report

Date: 2026-06-06
Environment: local
Frontend: http://127.0.0.1:5173
Backend: http://localhost:3001

## Coverage

- Landing page desktop and mobile visual pass.
- Public landing CTA and content extraction.
- Unauthenticated dashboard redirect to login.
- Authenticated dashboard QA skipped by request.

## Screenshots

- `qa/browser-act/landing-desktop-full.png`
- `qa/browser-act/landing-playwright-desktop-viewport.png`
- `qa/browser-act/landing-playwright-mobile.png`
- `qa/browser-act/dashboard-unauth.png`

## Results

### Landing Page

Status: Pass

- Hero value proposition is visible in the first viewport.
- Primary CTA and pricing CTA are visible.
- Mobile page renders full content without obvious horizontal overflow.
- Pricing, FAQ, pilot, workflow, and trust sections are present.

### Public Routing

Status: Pass

- Visiting `/` while unauthenticated redirects to `/login`.
- Login page renders a Google sign-in entrypoint.

### Dashboard Authenticated

Status: Skipped

- Browser-act remote assist failed with `Invalid authorization`.
- Playwright visible login was opened, but authenticated QA was skipped by user request.

## Issues

### Medium: Login branding still says "My Application"

The unauthenticated login screen displays:

- `Sign in to My Application`
- `Welcome back! Please sign in to continue`

This should use CS-HUB/Power-AI branding before market/pilot demos.

Recommended fix:

- Update Clerk/auth page copy or wrapper config so login reads `Sign in to CS-HUB`.

### Low: Browser-act mobile viewport was not reliable

Browser-act screenshot did not resize the page viewport as expected. Playwright was used for mobile visual QA instead.

Recommended fix:

- Keep Playwright as the responsive screenshot fallback for local QA.

## Tooling Notes

- Installed `uv` via winget.
- Installed `browser-act-cli` via `uv tool install browser-act-cli --python 3.12`.
- Browser-act API registration completed.
- Created browser-act browser: `cshub-local-qa`.
- Playwright Chromium browser binary was installed for fallback QA.
