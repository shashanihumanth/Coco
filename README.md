# Coco

Coco is a local-first, single-user to-do app for tracking your work life on your own machine.

## What it does

Coco currently runs as a local web app with a styled three-pane shell, an Inbox you can capture Tasks into, Areas and Projects, flat Tags, a Task detail panel, daily SQLite backups, JSON export and import, and Inbox, Today, Upcoming, All Tasks, Completed, Tag, Search, and Settings views.

- Captures Tasks: press `n` or use the **New Task** button, type a title, press Enter to save, and Esc to close. Quick-add stays open so you can capture several Tasks in a row. On a Project page captured Tasks are assigned to that Project; in Today they default to due today; everywhere else they land in the Inbox.
- Parses English due dates and times typed in quick-add, such as `tomorrow`, `fri 3pm`, `in 3 days`, `dec 24`, or a bare time like `3pm` (meaning today). The parsed date appears as a removable chip before saving, the date text is left out of the Task title, and a parsed date overrides Today's default.
- Organises work into Areas and Projects. Create Areas from the sidebar and rename or delete them; deleting an Area asks for confirmation showing its Project and Task counts and cascades to them. Areas never complete.
- Creates Projects inside an Area, renames them, edits Markdown notes with a sanitized edit/preview toggle, moves them between Areas, completes or reopens them, and deletes them after a confirmation showing Task counts. Project names are trimmed and unique within their Area.
- Shows Areas and their active Projects alphabetically in the sidebar. Area pages list their Projects alphabetically, and Project pages show open Tasks in manual order plus a collapsible Completed section.
- Reorders Tasks in the Inbox and on Project pages by dragging a Task's reorder handle, or by focusing the handle and pressing Arrow Up or Arrow Down. The order persists across reloads, new and reopened Tasks append at the end, and Today, Upcoming, All Tasks, Tag pages, and Completed stay automatically sorted.
- Completes a Project together with its open Tasks in one transaction after confirmation when there are open Tasks; reopening a Project leaves its Tasks Completed. Completed Projects leave the sidebar and collect in a collapsible section of the Completed view.
- Opens a selected Task in the detail panel (400px on desktop, full-screen on narrow windows) where you can edit the title, move the Task between Projects and the Inbox (appending it to the end of the destination), set a Due date (calendar day and optional time) and Priority (None, Low, Medium, or High), and edit a Markdown note with an edit/preview toggle; note previews render sanitized HTML with raw HTML, scripts, and Markdown images stripped or escaped as text.
- Adds a one-level Checklist to an open Task in the detail panel: add, edit inline, reorder, tick or untick, and delete items. Checklist items stay with the Task, never appear as Task rows, and ticking every item leaves the Task open; Completed Tasks show their checklist read-only until reopened.
- Adds flat Tags on Tasks: type inline `#tag` tokens in quick-add (stripped from the title) or add and remove Tags in the detail panel. Tag names match case-insensitively and keep the first-entered casing, unused Tags disappear from the sidebar automatically, and a Tag page lists its open Tasks sorted by due date, Priority, and title with a collapsible Completed section. Quick-add in a Tag view applies that Tag by default alongside any typed tags.
- Searches as you type from the Search view across Task titles, Markdown notes, checklist items, Tag names, and Project and Area names. Matching uses Unicode case folding (including multi-character cases such as `ß`/`SS` and Greek final sigma), SQL wildcard characters are matched literally, open Tasks are listed before Completed ones, matching Projects and Areas appear as jump results, and selecting a Task opens its detail panel. Search supports keyboard navigation with the arrow keys and Enter, plus `/` to focus the search field.
- Opens a command palette with `Cmd/Ctrl+K` (or the topbar Jump to… button) to navigate to views, Areas, Projects (including completed Projects), and Tags, search Tasks with the same matching as Search and open a Task's detail panel, start a new Task, or toggle the theme. The palette is keyboard-navigable with the arrow keys and Enter and closes with Esc; it has full mouse support.
- Works keyboard-first with direct shortcuts: `n` for a new Task, `c` to complete the selected Task, `e` to edit it, `/` to search, and `g` then `i`, `t`, `u`, `a`, or `c` to jump to Inbox, Today, Upcoming, All Tasks, or Completed. Shortcuts are ignored while typing in text fields. Press `?` (or use the sidebar Keyboard shortcuts button) to open the shortcut cheatsheet and Esc to close it.
- Opens Settings from the sidebar or command palette for Appearance, Data, Keyboard shortcuts, and About. Appearance offers Light, Dark, and System (the default), saves the choice on this device, applies it across the app, and shares it with the command palette's Toggle theme action. Data shows the backup folder, the last-backup status, a Back up now action, and JSON export and import controls. Keyboard shortcuts opens the cheatsheet overlay, and About shows the app version.
- Backs up its SQLite database on startup into a `backups/` folder beside `coco.db`, once per day and before migrations run, keeping the last 7 daily copies and pruning older daily copies. Manual **Back up now** copies are kept alongside them and do not evict daily copies. A backup failure is logged and shown in Settings' last-backup status without stopping Coco; **Back up now** creates a fresh backup and updates that status.
- Exports every Area, Project, Task, Tag, task–tag link, and Checklist item to a versioned JSON file, and imports one from Settings' Data section. Import validates the file and its integrity (rejecting duplicate ids or names, duplicate links, and dangling references), asks for confirmation, and replaces all current data in one SQLite transaction; invalid or versionless files show an inline error, and a failed import leaves existing data unchanged.
- Task rows show due dates with locale-friendly labels (Today, Tomorrow, or the weekday inside the coming week) and mark Overdue Tasks at the end of their due day or after their due time.
- Works from Today (open Tasks due today or Overdue), Upcoming (future-dated open Tasks grouped by day), and All Tasks (every open Task). Today and Upcoming sort by due date then Priority.
- Completes Tasks, which moves them out of the Inbox or Project into Completed, newest completion first. Completed Tasks are read-only until reopened, and reopening appends them to the end of the Inbox or their Project.
- Permanently deletes a Task only after a confirmation prompt.
- Reopens the last-viewed view or page on launch, including Search, Tag, Project, Area, and Settings pages, falling back to the Inbox on first launch or when the stored location is unknown, unsafe, or points at an Area, Project, or Tag that no longer exists.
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

| Variable        | Default                                                                                              | Effect                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `COCO_DATA_DIR` | Linux: `~/.local/share/coco`; macOS: `~/Library/Application Support/Coco`; Windows: `%APPDATA%\Coco` | Directory that holds `coco.db` and its `backups/` folder; created on startup when missing. |
| `PORT`          | `3000`                                                                                               | Port to serve on `127.0.0.1`. Invalid or busy ports exit with a clear error.               |
| `COCO_NO_OPEN`  | unset                                                                                                | Set to `1` to skip opening the browser on startup.                                         |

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
