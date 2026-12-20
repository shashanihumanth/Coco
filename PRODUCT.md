# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: TypeScript end to end — SvelteKit (adapter-node), SQLite via better-sqlite3 and Drizzle, Tailwind, Vitest, and Playwright (Chromium-only E2E). Chosen by the agent when the user set no stack constraints, for a fast single local process and typed data access.

## Users

A single person — the owner — using Coco on their own machine to run their work life. They capture work tasks quickly, organise them by Area → Project → Task, and work from Inbox, Today, Upcoming, All Tasks, and Completed. Coco is explicitly single-user; there are no other user groups.

## Product Purpose

Coco is a local-first web-based to-do app that gives one person a single trusted place to track everything in their work life. Success means the owner trusts Coco as their single place for work tasks — quick to capture and plan, with data private and local.

## Positioning

A local-first, single-user, keyboard-first premium work to-do app with no accounts, cloud, or sync; its data lives in a local SQLite database the owner controls and backs up.

## Operating Context

Coco runs on the owner's own computer as a local web app, started with `pnpm start` and opened in the browser at a loopback address; `pnpm dev` is used for development. The owner works from Inbox, Today, Upcoming, All Tasks, Completed, Areas → Projects, Tags, and Search; captures Tasks through a single quick-add input; and relies on daily local backups plus JSON export/import. No other tools or services are required to use it.

## Capabilities and Constraints

Core model: **Area → Project → Task** with strict ownership; a Task without a Project lives in the **Inbox**. Tasks carry a title, Markdown note, at most one Project, flat Tags, an optional due date (day with optional time), Priority (None/Low/Medium/High), a one-level Checklist, and an open/completed state. Projects may carry notes and can be completed (which completes their open Tasks); Areas never complete. Due dates drive Today and Overdue; Completed Tasks are read-only until reopened. Domain vocabulary is defined in `GLOSSARY.md`.

Deliberate v1 boundaries and constraints:

- Local-first, single machine, single user: no accounts, authentication, cloud deployment, multi-device sync, or cross-tab live sync.
- No recurrence, reminders/notifications, undo history, attachments, custom fields, saved filters, calendar view, or standalone notes/meetings.
- Areas and Projects sort alphabetically; manual ordering applies only to Tasks in Inbox and Projects; Tag pages sort automatically.
- Destructive deletes cascade after confirmation; backups keep the last 7 daily copies and support manual backup; JSON export/import replaces data after confirmation.
- UI copy is English only; dates use the user's local time zone and locale formatting.
- Quality bar: latest two desktop versions of Chrome, Firefox, and Safari; full keyboard operability; E2E tests run in Chromium only for now; no CI workflow (declined by the user) — checks run locally via scripts.

## Brand Commitments

Name: **Coco**. Confirmed voice and personality: calm, precise, tactile, keyboard-first, premium. No existing brand assets.

## Evidence on Hand

No application code, demo data, screenshots, brand assets, testimonials, or user research exist yet. The repository currently contains only planning and documentation files: `AGENTS.md`, `README.md`, `GLOSSARY.md`, `docs/adr/`, and `docs/agents/`. Do not fabricate content or evidence.

## Product Principles

1. Local-first and private by default — the owner's data stays on their machine in one SQLite file they can back up and export; no accounts, cloud, or sync in v1.
2. One trusted place for work life — every Task lives in the Inbox or under an Area → Project; nothing else competes for the definition of "work".
3. Speed over ceremony — quick capture, keyboard-first flows, direct shortcuts, and a command palette, with full mouse parity.
4. Calm, premium craft — restrained, precise interactions and accessible design that earns trust through consistency and polish.
5. Focused v1 — ship the capture → plan → complete loop well; recurrence, reminders, sync, and undo are deliberate post-v1 enhancements.

## Accessibility & Inclusion

WCAG 2.2 AA contrast and semantics; fully keyboard-operable with visible focus and screen-reader labels; respects `prefers-reduced-motion`; usable down to a 360px-wide window; English-only UI copy in v1.
