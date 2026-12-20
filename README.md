# Coco

Coco is a local-first, single-user to-do app for tracking your work life on your own machine.

## What it does

Coco currently runs as a local web app with a styled three-pane shell and an Inbox you can capture Tasks into. Projects, Areas, Tags and the other views are not implemented yet.

- Captures Tasks into the Inbox: press `n` or use the **New Task** button, type a title, press Enter to save, and Esc to close. Quick-add stays open so you can capture several Tasks in a row.
- Serves the built app on `127.0.0.1` only, in one Node process, and opens your browser.
- Stores its SQLite database in your operating system's application-data directory, outside the repository.
- Applies pending Drizzle migrations when it starts and exits with a clear error if the database or port is unavailable.
- Presents a warm paper-and-ink interface with light and dark themes, self-hosted Instrument Sans and Instrument Serif, keyboard focus styles, reduced-motion support, and a layout usable down to 360px.

## Requirements

- Node.js 22.17 or newer
- pnpm 10 or newer

## Install

```bash
pnpm install
pnpm build
pnpm start
```

`pnpm start` serves the built app at <http://127.0.0.1:3000> and opens it in your default browser. Press Ctrl+C to stop it.

## Configuration

| Variable        | Default                                                                                              | Effect                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `COCO_DATA_DIR` | Linux: `~/.local/share/coco`; macOS: `~/Library/Application Support/Coco`; Windows: `%APPDATA%\Coco` | Directory that holds `coco.db`; created on startup when missing.             |
| `PORT`          | `3000`                                                                                               | Port to serve on `127.0.0.1`. Invalid or busy ports exit with a clear error. |
| `COCO_NO_OPEN`  | unset                                                                                                | Set to `1` to skip opening the browser on startup.                           |

## Development

```bash
pnpm dev
```

`pnpm dev` runs the Vite/SvelteKit development server with hot module reloading. It uses the same data directory and applies pending migrations as needed.

Local checks:

```bash
pnpm check          # svelte-check and TypeScript
pnpm lint           # ESLint
pnpm format:check   # Prettier check (use pnpm format to write)
pnpm test           # Vitest: domain rules and SQLite integration
pnpm test:e2e       # Playwright E2E in Chromium
```

For the first E2E run, install the Chromium browser once with `pnpm exec playwright install chromium`. `pnpm test:e2e` builds and starts Coco on `127.0.0.1:4310` with a temporary `COCO_DATA_DIR`, so it never touches your real data directory.

Database schema changes generate a Drizzle migration in `drizzle/`:

```bash
pnpm exec drizzle-kit generate --name <migration-name>
```
