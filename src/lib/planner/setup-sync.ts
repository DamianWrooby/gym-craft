// When the setup wizard must sync Garmin before it lays out a plan (#449). Pure.
import { isSyncStale } from '$lib/utils/sync-staleness';

export interface SetupSyncState {
    /** Null when no Garmin account is linked. */
    email: string | null;
    sessionToken: string | null;
    lastSyncedAt: string | null;
    backfillComplete: boolean;
}

/** Judged: three missing days barely move a 28-day average; a longer gap makes week 1 too small. */
export const SETUP_SYNC_STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export function needsSetupSync(
    state: Pick<SetupSyncState, 'lastSyncedAt' | 'backfillComplete'>,
    now: Date = new Date(),
): boolean {
    return !state.backfillComplete || isSyncStale(state.lastSyncedAt, now, SETUP_SYNC_STALE_AFTER_MS);
}
