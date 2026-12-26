// Browser side of revisions and check-ins (ADR 0015). Like week generation, the browser holds only
// ids: it asks the proxy to run a revision's AI request, then asks the app to finalize it.
import { m } from '$lib/paraglide/messages.js';
import { runOnProxy } from './generation-client';
import { failure, post, type ClientError } from './post';
import type { RecutResult } from './core/recut';
import type { SchoolId } from './schools/types';

export type RevisionRunResult =
    { revision: 'GENERATED' } | { revision: 'FAILED'; retriesLeft: number } | { revision: 'PENDING'; offline: boolean };

export async function finalizeRevision(userId: string, weekId: string): Promise<RevisionRunResult> {
    const { ok, json, offline } = await post(`/api/user/${userId}/plan/weeks/${weekId}/revision/finalize`);
    if (!ok || !json?.data) return { revision: 'PENDING', offline };
    return json.data as RevisionRunResult;
}

export async function runRevision(input: {
    userId: string;
    weekId: string;
    aiRequestId: string;
    session: string;
}): Promise<RevisionRunResult> {
    await runOnProxy(input.session, input.aiRequestId);
    return finalizeRevision(input.userId, input.weekId);
}

export async function retryRevision(userId: string, weekId: string): Promise<{ ok: true } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/weeks/${weekId}/revision/retry`);
    return result.ok ? { ok: true } : failure(result, m.client_retry_failed());
}

/** The outcome kinds the revision route answers with. */
export type RevisionRequestKind = 'no-change' | 'ask' | 'capped' | 'requested';

export async function requestRevision(
    userId: string,
    trigger: 'ATHLETE' | 'CHECK_IN',
): Promise<{ kind: RevisionRequestKind } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/revision`, { trigger });
    if (!result.ok) return failure(result, m.client_revision_failed());
    return { kind: (result.json?.data as { kind: RevisionRequestKind }).kind };
}

export async function saveCheckIn(
    userId: string,
    feeling: string,
    reason: string | null,
): Promise<{ ok: true } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/check-ins`, { feeling, reason });
    return result.ok ? { ok: true } : failure(result, m.client_checkin_failed());
}

export async function dismissCheckInProposal(userId: string): Promise<{ ok: true } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/check-ins/dismiss`);
    return result.ok ? { ok: true } : failure(result, m.client_save_failed());
}

export async function dismissRecutSuggestion(userId: string): Promise<{ ok: true } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/recut-suggestion/dismiss`);
    return result.ok ? { ok: true } : failure(result, m.client_save_failed());
}

export interface RecutAnswer {
    applied: boolean;
    kind: Exclude<RecutResult['kind'], 'refused'>;
    summary: string;
    losses: string[];
}

/** Previews a recut (or applies it with `confirm`); an absorbed goal-date move is applied at once. */
export async function recutPlan(
    userId: string,
    change: { endDate?: string; schoolId?: SchoolId },
    confirm = false,
): Promise<RecutAnswer | ClientError> {
    const result = await post(`/api/user/${userId}/plan/recut`, { ...change, confirm });
    if (!result.ok) return failure(result, m.client_recut_failed());
    return result.json?.data as RecutAnswer;
}

/** Abandons the active plan so the athlete can start a new one (#435). Costs one plan revision. */
export async function abandonPlan(userId: string): Promise<{ ok: true } | ClientError> {
    const result = await post(`/api/user/${userId}/plan/abandon`);
    if (!result.ok) return failure(result, m.client_abandon_failed());
    return { ok: true };
}
