<script lang="ts">
	import { DatabaseBackup, Keyboard, Monitor, Moon, Sun } from '@lucide/svelte';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatCompletedAt } from '#lib/domain/format-date';
	import type { ThemePreference } from '#lib/domain/theme';
	import type { BackupStatus } from '#lib/server/backups';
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
								<Icon size={18} />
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
					Coco saves a daily backup of your database on startup and keeps the last 7 copies.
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
				<button
					type="button"
					class="backup-button"
					disabled={backingUp}
					onclick={() => void backUpNow()}
				>
					<DatabaseBackup size={18} aria-hidden="true" />
					<span>{backingUp ? 'Backing up…' : 'Back up now'}</span>
				</button>
				{#if backupActionError && backupStatus.status !== 'failure'}
					<p class="data-error" role="alert">{backupActionError}</p>
				{/if}
			</section>

			<section class="settings-section" aria-labelledby="shortcuts-heading">
				<h2 id="shortcuts-heading" class="settings-heading">Keyboard shortcuts</h2>
				<p class="settings-copy">Open the cheatsheet to see every shortcut in Coco.</p>
				<button
					type="button"
					class="shortcuts-button"
					onclick={() => void requestShortcutOverlay()}
				>
					<Keyboard size={18} aria-hidden="true" />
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

	.data-error {
		color: var(--red);
		font-size: 0.8125rem;
		line-height: 1.45;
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
	}
</style>
