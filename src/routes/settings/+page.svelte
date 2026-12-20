<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		CircleAlert,
		DatabaseBackup,
		Download,
		Keyboard,
		Monitor,
		Moon,
		Sun,
		Upload
	} from '@lucide/svelte';
	import { tick } from 'svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import type { ThemePreference } from '#lib/domain/theme';
	import type { BackupStatus } from '#lib/server/backups';
	import type { ImportCounts, ImportSummary } from '#lib/server/json-transfer';
	import { requestShortcutOverlay } from '#lib/shortcuts-runtime';
	import { getThemePreference, setThemePreference } from '#lib/theme-state.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const themeOptions: {
		value: ThemePreference;
		label: string;
		description: string;
		icon: typeof Sun;
	}[] = [
		{ value: 'light', label: 'Light', description: 'Always use light.', icon: Sun },
		{ value: 'dark', label: 'Dark', description: 'Always use dark.', icon: Moon },
		{
			value: 'system',
			label: 'System',
			description: 'Follows your computer.',
			icon: Monitor
		}
	];

	const themePreference = $derived(getThemePreference());

	interface BackupResponse {
		ok?: boolean;
		error?: { message?: string };
		status?: BackupStatus;
	}

	let backupStatusOverride = $state<BackupStatus | null>(null);
	const backupStatus = $derived(backupStatusOverride ?? data.backupStatus);
	let backingUp = $state(false);
	let backupActionError = $state<string | null>(null);

	interface ImportResponse extends Partial<ImportSummary> {
		ok?: boolean;
		error?: { message?: string };
	}

	let fileInput: HTMLInputElement | undefined = $state();
	let importButton: HTMLButtonElement | undefined = $state();
	let cancelImportButton: HTMLButtonElement | undefined = $state();
	let exportButton: HTMLButtonElement | undefined = $state();
	let exporting = $state(false);
	let exportStatus = $state<string | null>(null);
	let exportError = $state<string | null>(null);
	let selectedFileName = $state<string | null>(null);
	let selectedFileText = $state<string | null>(null);
	let readingFile = $state(false);
	let importChecking = $state(false);
	let importing = $state(false);
	let importError = $state<string | null>(null);
	let importStatus = $state<string | null>(null);
	let pendingImport = $state<{
		text: string;
		fileName: string;
		counts: ImportCounts;
	} | null>(null);
	let confirmingImport = $state(false);

	const backupStatusText = $derived.by(() => {
		if (backupStatus.status === 'failure') {
			return backupStatus.error
				? `Last backup failed: ${backupStatus.error}`
				: 'Last backup failed.';
		}
		if (backupStatus.status === 'never') return 'No backup has been made yet.';
		const when = formatCompletedAt(backupStatus.lastBackupAt);
		return when ? `Last backup: ${when}` : 'Last backup: completed.';
	});

	const importBusy = $derived(
		readingFile || importChecking || importing || confirmingImport || !selectedFileText
	);

	function plural(count: number, singular: string, pluralForm: string): string {
		return `${count} ${count === 1 ? singular : pluralForm}`;
	}

	function describeCounts(counts: ImportCounts): string {
		const parts = [
			plural(counts.areas, 'Area', 'Areas'),
			plural(counts.projects, 'Project', 'Projects'),
			plural(counts.tasks, 'Task', 'Tasks'),
			plural(counts.tags, 'Tag', 'Tags'),
			plural(counts.taskTags, 'Tag link', 'Tag links'),
			plural(counts.checklistItems, 'Checklist item', 'Checklist items')
		];
		return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
	}

	async function readPayload(response: Response): Promise<ImportResponse | null> {
		try {
			return (await response.json()) as ImportResponse;
		} catch {
			return null;
		}
	}

	function resetImportAttempt() {
		importError = null;
		importStatus = null;
		pendingImport = null;
		confirmingImport = false;
	}

	async function handleFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		resetImportAttempt();
		selectedFileText = null;
		selectedFileName = null;
		if (!file) return;
		selectedFileName = file.name;
		readingFile = true;
		try {
			selectedFileText = await file.text();
		} catch {
			importError = 'Coco could not read that file. Choose another JSON file.';
			selectedFileName = null;
			selectedFileText = null;
		} finally {
			readingFile = false;
		}
	}

	async function exportJson() {
		if (exporting) return;
		exporting = true;
		exportError = null;
		exportStatus = null;
		try {
			const response = await fetch('/api/export');
			if (!response.ok) {
				exportError = 'Coco could not export your data. Try again.';
				return;
			}
			const blob = await response.blob();
			const disposition = response.headers.get('content-disposition') ?? '';
			const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'coco-export.json';
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = filename;
			link.style.display = 'none';
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 0);
			exportStatus = `Exported ${filename}.`;
		} catch {
			exportError = 'Coco could not reach the server. Try again.';
		} finally {
			exporting = false;
		}
	}

	async function reviewImport() {
		if (importBusy || selectedFileText === null || selectedFileName === null) return;
		importChecking = true;
		importError = null;
		importStatus = null;
		pendingImport = null;
		try {
			const response = await fetch('/api/import?validate=1', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: selectedFileText
			});
			const payload = await readPayload(response);
			if (!response.ok || !payload?.ok || !payload.counts) {
				importError =
					payload?.error?.message ??
					'That file is not a valid Coco export. Choose a JSON file exported from Coco.';
				return;
			}
			pendingImport = {
				text: selectedFileText,
				fileName: selectedFileName,
				counts: payload.counts
			};
			confirmingImport = true;
			void tick().then(() => cancelImportButton?.focus());
		} catch {
			importError = 'Coco could not reach the server. Try again.';
		} finally {
			importChecking = false;
		}
	}

	function cancelImport() {
		confirmingImport = false;
		pendingImport = null;
		void tick().then(() => importButton?.focus());
	}

	async function confirmImport() {
		if (!pendingImport || importing) return;
		const attempt = pendingImport;
		importing = true;
		importError = null;
		importStatus = null;
		try {
			const response = await fetch('/api/import', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: attempt.text
			});
			const payload = await readPayload(response);
			if (!response.ok || !payload?.ok || !payload.counts) {
				importError =
					payload?.error?.message ??
					'Coco could not import that file. Your existing data is unchanged.';
				confirmingImport = false;
				pendingImport = null;
				void tick().then(() => importButton?.focus());
				return;
			}
			importStatus = `Imported ${describeCounts(payload.counts)}. All current data was replaced.`;
			confirmingImport = false;
			pendingImport = null;
			selectedFileName = null;
			selectedFileText = null;
			if (fileInput) fileInput.value = '';
			await invalidateAll();
			void tick().then(() => fileInput?.focus());
		} catch {
			importError = 'Coco could not reach the server. Try again.';
			confirmingImport = false;
			pendingImport = null;
		} finally {
			importing = false;
		}
	}

	async function backUpNow() {
		if (backingUp) return;
		backingUp = true;
		backupActionError = null;
		try {
			const response = await fetch('/api/backups', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
			let payload: BackupResponse | null = null;
			try {
				payload = (await response.json()) as BackupResponse;
			} catch {
				payload = null;
			}
			if (payload?.status) backupStatusOverride = payload.status;
			if (!response.ok) {
				backupActionError = payload?.error?.message ?? 'Coco could not create a backup. Try again.';
			}
		} catch {
			backupActionError = 'Coco could not reach the server. Try again.';
		} finally {
			backingUp = false;
		}
	}
</script>

<AppShell
	current="settings"
	areas={data.sidebarAreas}
	projects={data.paletteProjects}
	tags={data.tags}
	title="Settings"
	countText="Local"
	countAriaLabel="Settings are stored locally on this device"
>
	<div class="settings-layout">
		<div class="settings-panel">
			<section class="settings-section" aria-labelledby="appearance-heading">
				<h2 id="appearance-heading" class="settings-heading">Appearance</h2>
				<p class="settings-copy">Choose how Coco looks. Your choice is saved on this device.</p>
				<fieldset class="theme-options">
					<legend class="sr-only">Theme</legend>
					{#each themeOptions as option (option.value)}
						{@const Icon = option.icon}
						<label class="theme-option" class:is-selected={themePreference === option.value}>
							<input
								class="theme-option-input"
								type="radio"
								name="theme"
								value={option.value}
								checked={themePreference === option.value}
								aria-label={option.label}
								aria-describedby={option.value === 'system'
									? `theme-description-${option.value} theme-default-badge`
									: `theme-description-${option.value}`}
								onchange={() => setThemePreference(option.value)}
							/>
							<span class="theme-option-icon" aria-hidden="true">
								<Icon size={20} strokeWidth={1.5} />
							</span>
							<span class="theme-option-text">
								<span class="theme-option-top">
									<span class="theme-option-label">{option.label}</span>
									{#if option.value === 'system'}
										<span id="theme-default-badge" class="theme-option-badge">Default</span>
									{/if}
								</span>
								<span id={`theme-description-${option.value}`} class="theme-option-description">
									{option.description}
								</span>
							</span>
							<span class="theme-option-indicator" aria-hidden="true"></span>
						</label>
					{/each}
				</fieldset>
			</section>

			<section class="settings-section" aria-labelledby="data-heading">
				<h2 id="data-heading" class="settings-heading">Data</h2>
				<p class="settings-copy">
					Coco saves a daily backup of your database on startup and keeps the last 7 daily copies.
					Back up now creates an extra copy without replacing them. You can also export all your
					data as a JSON file.
				</p>
				<dl class="data-details">
					<div class="data-row">
						<dt class="data-label">Backup folder</dt>
						<dd class="data-value data-path">{backupStatus.folder}</dd>
					</div>
					<div class="data-row">
						<dt class="data-label">Last backup</dt>
						<dd
							id="backup-status"
							class="data-value data-status"
							class:is-error={backupStatus.status === 'failure'}
							role="status"
							aria-live="polite"
						>
							{backupStatusText}
						</dd>
					</div>
				</dl>
				<div class="data-actions">
					<button
						type="button"
						class="backup-button"
						disabled={backingUp}
						onclick={() => void backUpNow()}
					>
						<DatabaseBackup aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>{backingUp ? 'Backing up…' : 'Back up now'}</span>
					</button>
					<button
						bind:this={exportButton}
						type="button"
						class="secondary-action"
						disabled={exporting}
						onclick={() => void exportJson()}
					>
						<Download aria-hidden="true" size={20} strokeWidth={1.5} />
						<span>{exporting ? 'Exporting…' : 'Export JSON'}</span>
					</button>
				</div>
				{#if backupActionError && backupStatus.status !== 'failure'}
					<p class="data-error" role="alert">{backupActionError}</p>
				{/if}
				{#if exportStatus}
					<p id="export-status" class="data-note" role="status" aria-live="polite">
						{exportStatus}
					</p>
				{/if}
				{#if exportError}
					<p class="data-error" role="alert">{exportError}</p>
				{/if}

				<div class="import-block">
					<h3 id="import-heading" class="data-subheading">Import from JSON</h3>
					<p id="import-help" class="settings-copy">
						Replace all current Areas, Projects, Tasks, Tags, and Checklists with a Coco JSON
						export. Nothing is merged.
					</p>
					<div class="import-controls">
						<div class="file-picker">
							<input
								bind:this={fileInput}
								id="import-file"
								class="file-input"
								type="file"
								accept=".json,application/json"
								aria-label="Choose JSON file"
								aria-describedby="import-help"
								onchange={handleFileChange}
							/>
							<span class="file-button" class:has-file={selectedFileName !== null}>
								<Upload aria-hidden="true" size={20} strokeWidth={1.5} />
								<span class="file-button-text">
									{selectedFileName ?? 'Choose JSON file'}
								</span>
							</span>
						</div>
						<button
							bind:this={importButton}
							type="button"
							class="secondary-action"
							disabled={importBusy}
							aria-describedby="import-help"
							onclick={() => void reviewImport()}
						>
							<span>{importChecking ? 'Checking…' : 'Import JSON'}</span>
						</button>
					</div>
					{#if importError}
						<p class="data-error import-error" role="alert">
							<CircleAlert aria-hidden="true" size={20} strokeWidth={1.5} />
							<span>{importError}</span>
						</p>
					{/if}
					{#if confirmingImport && pendingImport}
						<div
							class="import-confirm"
							role="alertdialog"
							aria-labelledby="import-confirm-title"
							aria-describedby="import-confirm-copy"
						>
							<h4 id="import-confirm-title" class="confirm-title">Replace all Coco data?</h4>
							<p id="import-confirm-copy" class="confirm-copy">
								Importing “{pendingImport.fileName}” will permanently delete your current data and
								replace it with {describeCounts(pendingImport.counts)}. This cannot be undone.
							</p>
							<div class="confirm-actions">
								<button
									bind:this={cancelImportButton}
									type="button"
									class="secondary-action"
									onclick={cancelImport}
								>
									Cancel
								</button>
								<button
									type="button"
									class="danger-action"
									disabled={importing}
									onclick={() => void confirmImport()}
								>
									{importing ? 'Importing…' : 'Replace all data'}
								</button>
							</div>
						</div>
					{/if}
					{#if importStatus}
						<p class="data-note" role="status" aria-live="polite">{importStatus}</p>
					{/if}
				</div>
			</section>

			<section class="settings-section" aria-labelledby="shortcuts-heading">
				<h2 id="shortcuts-heading" class="settings-heading">Keyboard shortcuts</h2>
				<p class="settings-copy">Open the cheatsheet to see every shortcut in Coco.</p>
				<button
					type="button"
					class="shortcuts-button"
					onclick={() => void requestShortcutOverlay()}
				>
					<Keyboard aria-hidden="true" size={20} strokeWidth={1.5} />
					<span>Open keyboard shortcuts</span>
					<kbd class="keycap" aria-hidden="true">?</kbd>
				</button>
			</section>

			<section class="settings-section" aria-labelledby="about-heading">
				<h2 id="about-heading" class="settings-heading">About</h2>
				<p class="about-copy">Coco is a local-first to-do app for tracking your work life.</p>
				<p class="about-version-row">
					<span class="about-label">Version</span>
					<span class="about-version">{data.version}</span>
				</p>
			</section>
		</div>
	</div>
</AppShell>

<style>
	.settings-layout {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
	}

	.settings-panel {
		background-color: var(--paper-raised);
		border: 1px solid var(--rule);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-paper);
	}

	.settings-section {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 24px;
	}

	.settings-section + .settings-section {
		border-top: 1px solid var(--rule);
	}

	.settings-heading {
		font-family: 'Instrument Serif', Georgia, serif;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.15;
		letter-spacing: -0.01em;
		color: var(--ink);
	}

	.settings-copy,
	.about-copy {
		max-width: 60ch;
		color: var(--ink-soft);
		font-size: 0.875rem;
		line-height: 1.5;
	}

	.theme-options {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		min-width: 0;
		margin: 4px 0 0;
		padding: 0;
		border: 0;
	}

	.theme-option {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		min-height: 68px;
		padding: 12px 14px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background-color: var(--paper);
		cursor: pointer;
		transition: border-color var(--motion-fast) var(--ease-out);
	}

	.theme-option:hover {
		background-color: var(--paper-inset);
		border-color: var(--rule-strong);
	}

	.theme-option.is-selected {
		background-color: var(--terracotta-soft);
		border-color: var(--terracotta);
	}

	.theme-option:has(.theme-option-input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}

	.theme-option-input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.theme-option-input:focus-visible {
		outline: none;
	}

	.theme-option-icon {
		display: inline-flex;
		flex-shrink: 0;
		color: var(--ink-muted);
		transition: color var(--motion-fast) var(--ease-out);
	}

	.theme-option.is-selected .theme-option-icon {
		color: var(--terracotta-deep);
	}

	.theme-option-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.theme-option-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.theme-option-label {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
	}

	.theme-option.is-selected .theme-option-label {
		color: var(--terracotta-deep);
	}

	.theme-option-description {
		margin-top: 2px;
		color: var(--ink-soft);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	.theme-option.is-selected .theme-option-description {
		color: var(--terracotta-deep);
	}

	.theme-option-badge {
		display: inline-flex;
		align-items: center;
		padding: 2px 6px;
		border: 1px solid var(--rule);
		border-radius: 999px;
		background-color: var(--paper-raised);
		color: var(--ink-soft);
		font-size: 0.6875rem;
		font-weight: 600;
		line-height: 1.2;
	}

	.theme-option-indicator {
		position: relative;
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		border: 1.5px solid var(--rule-strong);
		border-radius: 50%;
		background-color: var(--paper-raised);
		transition: border-color var(--motion-fast) var(--ease-out);
	}

	.theme-option.is-selected .theme-option-indicator {
		border-color: var(--terracotta-deep);
	}

	.theme-option.is-selected .theme-option-indicator::after {
		content: '';
		position: absolute;
		inset: 3px;
		border-radius: 50%;
		background-color: var(--terracotta);
	}

	.shortcuts-button {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		align-self: flex-start;
		min-height: 40px;
		padding: 8px 12px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		text-align: left;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}

	.shortcuts-button:hover {
		background-color: var(--paper-inset);
	}

	.shortcuts-button :global(svg) {
		flex-shrink: 0;
		color: var(--ink-soft);
	}

	.shortcuts-button .keycap {
		min-width: 22px;
		height: 22px;
	}

	.data-details {
		display: grid;
		gap: 10px;
		margin: 4px 0 0;
	}

	.data-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.data-row {
		display: grid;
		grid-template-columns: 112px minmax(0, 1fr);
		gap: 12px;
		align-items: baseline;
	}

	.data-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.4;
		letter-spacing: 0.01em;
	}

	.data-value {
		margin: 0;
		color: var(--ink);
		font-size: 0.875rem;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}

	.data-value.is-error {
		color: var(--red);
	}

	.backup-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		align-self: flex-start;
		min-height: 40px;
		padding: 0 12px;
		border: 1px solid var(--terracotta);
		border-radius: var(--radius-sm);
		background-color: var(--terracotta);
		color: var(--terracotta-ink);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}

	.backup-button:hover:not(:disabled) {
		background-color: var(--terracotta-deep);
		border-color: var(--terracotta-deep);
	}

	.backup-button:disabled {
		cursor: default;
		opacity: 0.8;
	}

	.secondary-action,
	.danger-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 40px;
		padding: 0 12px;
		border-radius: var(--radius-sm);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}

	.secondary-action {
		border: 1px solid var(--rule-strong);
		background-color: var(--paper);
		color: var(--ink);
	}

	.secondary-action:hover:not(:disabled) {
		background-color: var(--paper-inset);
	}

	.danger-action {
		border: 1px solid var(--red);
		background-color: transparent;
		color: var(--red);
	}

	.danger-action:hover:not(:disabled) {
		background-color: var(--red-soft);
	}

	.secondary-action:disabled,
	.danger-action:disabled {
		cursor: not-allowed;
		opacity: 0.6;
	}

	.data-error {
		color: var(--red);
		font-size: 0.8125rem;
		line-height: 1.45;
	}

	.import-error {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		overflow-wrap: anywhere;
	}

	.import-error :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}

	.data-note {
		color: var(--ink-soft);
		font-size: 0.8125rem;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.import-block {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 4px;
		padding-top: 16px;
		border-top: 1px solid var(--rule);
	}

	.data-subheading {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
	}

	.import-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.file-picker {
		position: relative;
		display: inline-flex;
		min-width: 0;
		max-width: 100%;
	}

	.file-input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.file-input:focus-visible {
		outline: none;
	}

	.file-picker:has(.file-input:focus-visible) .file-button {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}

	.file-button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		min-height: 40px;
		padding: 6px 12px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background-color: var(--paper);
		color: var(--ink);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
		text-align: left;
		transition: background-color var(--motion-fast) var(--ease-out);
	}

	.file-picker:hover .file-button {
		background-color: var(--paper-inset);
	}

	.file-button :global(svg) {
		flex-shrink: 0;
		color: var(--ink-soft);
	}

	.file-button-text {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.import-confirm {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background-color: var(--paper);
	}

	.confirm-title {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
	}

	.confirm-copy {
		color: var(--ink-soft);
		font-size: 0.8125rem;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.confirm-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}

	.about-version-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 8px;
		margin-top: 2px;
	}

	.about-label {
		color: var(--ink-muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: 0.01em;
	}

	.about-version {
		color: var(--ink);
		font-size: 0.9375rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		line-height: 1.35;
	}

	@media (max-width: 600px) {
		.theme-options {
			grid-template-columns: 1fr;
		}

		.theme-option {
			min-height: 60px;
			padding: 10px 12px;
		}
	}

	@media (max-width: 480px) {
		.settings-section {
			padding: 20px 16px;
		}

		.data-row {
			grid-template-columns: 1fr;
			gap: 2px;
		}

		.import-controls {
			flex-direction: column;
			align-items: stretch;
		}

		.file-picker {
			width: 100%;
		}

		.file-button {
			width: 100%;
		}
	}
</style>
