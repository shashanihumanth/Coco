# TypeScript stack: SvelteKit, SQLite, Drizzle, Tailwind

Coco is built end to end in TypeScript: SvelteKit served by a small Node process, SQLite accessed through better-sqlite3 and Drizzle, Tailwind for styling, and Vitest + Playwright for tests. A single local process with a local SQLite file matches the local-first shape and starts fast; the framework and database choices would be costly to swap later.
