<script lang="ts">
    // The horizon is laid out from recent training, so setup brings an old Garmin sync up to date
    // first (#449). A failed sync never blocks setup: the athlete sees why and what it costs.
    import { onDestroy, onMount } from 'svelte';
    import { getModalStore } from '@skeletonlabs/skeleton';
    import { m } from '$lib/paraglide/messages.js';
    import { invalidateAll } from '$app/navigation';
    import { runProxySync, type RunProxySyncResult, type SyncSummary } from '$lib/garmin/run-proxy-sync';
    import { withGarminLogin, type GarminLogin, type GarminLoginFailure } from '$lib/garmin/garmin-login';
    import { askGarminCredentials, askGarminMfaCode } from '$lib/garmin/garmin-login-modal';
    import type { SetupSyncState } from '$lib/planner/setup-sync';
    import { formatRelativeTime } from '$lib/utils/relative-time';

    export let userId: string;
    export let garmin: SetupSyncState;
    export let backfillDays: number;
    /** Recent running exists, so the volume does not come from the default. */
    export let hasRecentVolume: boolean;
    /** True until the layout may read the activities. The page starts it true when a sync is due. */
    export let syncing: boolean;

    const modalStore = getModalStore();

    let progress: string | null = null;
    let imported: number | null = null;
    let error: string | null = null;
    let destroyed = false;

    onMount(() => {
        // No login prompt on its own: a dead session shows the warning, and the athlete decides.
        if (syncing) void run(sync);
    });
    onDestroy(() => (destroyed = true));

    const signInAndSync = () =>
        run(() =>
            withGarminLogin(
                userId,
                sync,
                () => askGarminCredentials(modalStore, { body: m.setup_sync_login_body() }),
                (retry) => askGarminMfaCode(modalStore, retry),
            ),
        );

    function sync(login: GarminLogin | null = null): Promise<RunProxySyncResult> {
        return runProxySync({
            userId,
            garminEmail: login?.email ?? garmin.email,
            sessionToken: login?.sessionToken ?? garmin.sessionToken,
            syncState: { backfillComplete: garmin.backfillComplete, lastSyncedAt: garmin.lastSyncedAt },
            backfillDays,
            onProgress: (completed, total) => {
                progress = total > 1 ? m.running_sync_progress({ completed, total }) : null;
            },
            // Scoring the new runs goes on after this and can take minutes; the volume is ready now.
            onActivitiesSaved: (summary) => void finish(summary),
        });
    }

    async function run(action: () => Promise<RunProxySyncResult | GarminLoginFailure>) {
        syncing = true;
        error = null;
        let result: RunProxySyncResult | GarminLoginFailure;
        try {
            result = await action();
        } catch {
            return fail(m.running_sync_failed());
        }
        if (result.ok) return;
        // Another tab synced in the meantime: its activities are the ones to read.
        if (result.code === 'STALE_STATE') return finish(null);
        if (result.code === 'LOGIN_CANCELLED' && garmin.email == null) return fail(null);
        fail(failureText(result.code, result.message));
    }

    async function finish(summary: SyncSummary | null) {
        if (destroyed) return;
        try {
            await invalidateAll();
            imported = summary?.activitiesUpserted ?? null;
        } finally {
            progress = null;
            syncing = false;
        }
    }

    function fail(message: string | null) {
        error = message;
        progress = null;
        syncing = false;
    }

    function failureText(code: string, message: string): string {
        switch (code) {
            case 'INVALID_TOKEN':
            case 'GARMIN_EMAIL_NOT_CONFIGURED':
            case 'LOGIN_CANCELLED':
                return m.setup_sync_needs_login();
            case 'LOGIN_FAILED':
                return message;
            case 'RATE_LIMITED':
                return m.running_sync_rate_limited();
            case 'GARMIN_TIMEOUT':
                return m.running_sync_timeout();
            default:
                return `${m.running_sync_failed()}.`;
        }
    }
</script>

{#if syncing}
    <section class="gc-panel p-4 text-sm" role="status">
        <p class="font-bold">{m.setup_sync_running()}</p>
        <p class="text-slate-300">{progress ?? m.setup_sync_running_hint()}</p>
    </section>
{:else if garmin.email == null}
    {#if !hasRecentVolume}
        <section class="gc-panel p-4 text-sm space-y-3" role="status">
            {#if error}<p class="text-amber-300">{error}</p>{/if}
            <p>{m.setup_sync_not_linked()}</p>
            <button type="button" class="gc-ghost" on:click={signInAndSync}>{m.setup_sync_connect()}</button>
        </section>
    {/if}
{:else if error}
    <section class="gc-panel p-4 text-sm space-y-3" role="alert">
        <p class="text-amber-300">{error}</p>
        <p>
            {garmin.lastSyncedAt
                ? m.setup_sync_old_data({ ago: formatRelativeTime(garmin.lastSyncedAt) })
                : m.setup_sync_no_data()}
        </p>
        <button type="button" class="gc-ghost" on:click={signInAndSync}>{m.common_retry()}</button>
    </section>
{:else if imported != null}
    <p class="text-sm text-sky-300" role="status">{m.running_sync_done({ count: imported })}</p>
{/if}
