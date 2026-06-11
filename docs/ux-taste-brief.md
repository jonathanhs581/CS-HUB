# CS-HUB UX Taste Brief

Purpose: keep Taste Skill usage focused on market readiness, not visual churn.

## Design Read

CS-HUB is a managed-pilot B2B SaaS product for Indonesian SMB owners and small CS teams that run customer conversations through WhatsApp. The interface should feel operational, calm, trustworthy, and fast to scan. It should not feel like a generic AI landing page or a decorative marketing site.

## Audience

- Owner or operator: wants control, visibility, and fewer missed chats.
- Supervisor: wants queue, SLA risk, workload, and agent activity clarity.
- Agent: wants a fast workspace for assigned tickets, replies, notes, transfer, and close.

## Taste Direction

- Foundation: existing React, Tailwind v4, shadcn/ui, Geist, lucide.
- Marketing pages: clear proof, managed setup, demo-first CTA, low visual noise.
- Dashboard: dense but not cramped, utilitarian, predictable, low motion.
- Color: neutral surfaces with one WhatsApp-adjacent green accent.
- Shape: compact radius, visible dividers, cards only where they frame a real object.

## Anti-Goals

- Do not rewrite the frontend or replace the component system.
- Do not make dashboard sections look like landing-page hero blocks.
- Do not add heavy animations, decorative gradients, or novelty UI.
- Do not hide operational controls behind clever visual patterns.

## UX Audit Checklist

Landing:

- Value is clear in five seconds: shared WhatsApp inbox for small CS teams.
- CTA sells a managed demo/pilot, not self-serve signup.
- Pricing explains who each plan is for and what happens next.
- Trust copy names QR setup, access boundaries, and pilot support plainly.

Dashboard:

- First empty state tells admin to add a WhatsApp channel.
- Tickets panel explains why it is empty: no session, no tickets, or no matching filter.
- Conversation panel makes the next action obvious.
- Realtime disconnect and closed-ticket states are visible before the user types.

Agent workflow:

- Reply, attach, templates, details, transfer, and close stay within one screen.
- Disabled states explain why the action is unavailable.
- Counts and timestamps use tabular/scannable typography where useful.

Admin workflow:

- Add WhatsApp session uses business-friendly naming guidance.
- QR dialog tells the user exactly where to scan from WhatsApp.
- Invite/user flows should preserve direct errors from Clerk/backend.

## Release Gate

For each UI polish pass, ship only if:

- Typecheck passes.
- Build passes.
- Desktop and mobile dashboard layout do not lose the core three-step flow: channel, ticket, chat.
- The change improves clarity or conversion, not only appearance.
