import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$env/static/public', () => ({ PUBLIC_APP_ENV: 'development' }));

import { runProxySync } from './run-proxy-sync';

const userId = 'user-1';
const garminEmail = 'athlete@example.com';
const sessionToken = 'sess-token-abc';
const syncState = { backfillComplete: false, lastSyncedAt: null };

function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const fetchMock = vi.fn();

beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('runProxySync', () => {
    it('short-circuits when no Garmin email is configured', async () => {
        const result = await runProxySync({ userId, garminEmail: null, sessionToken, syncState, backfillDays: 60 });
        expect(result).toEqual({ ok: false, code: 'GARMIN_EMAIL_NOT_CONFIGURED', message: expect.any(String) });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('short-circuits with INVALID_TOKEN when there is no session token', async () => {
        const result = await runProxySync({ userId, garminEmail, sessionToken: null, syncState, backfillDays: 60 });
        expect(result).toEqual({ ok: false, code: 'INVALID_TOKEN', message: expect.any(String) });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sends the session token as a Bearer header to the proxy (no credentials)', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'backfill', activitiesUpserted: 1, lastSyncedAt: 'x' } }),
            );

        await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        const proxyInit = fetchMock.mock.calls[0][1];
        expect(proxyInit.headers.Authorization).toBe(`Bearer ${sessionToken}`);
        const proxyBody = JSON.parse(proxyInit.body);
        expect(proxyBody.username).toBeUndefined();
        expect(proxyBody.password).toBeUndefined();
        expect(proxyBody.startDate).toBeDefined();
    });

    it('reports the saved activities before it scores the new runs', async () => {
        const summary = {
            mode: 'incremental',
            activitiesUpserted: 1,
            lastSyncedAt: '2026-06-02T12:00:00.000Z',
            runsNeedingDetail: ['1'],
        };
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { data: summary }))
            .mockResolvedValue(jsonResponse(500, {}));
        const callsWhenSaved: number[] = [];

        await runProxySync({
            userId,
            garminEmail,
            sessionToken,
            syncState: { backfillComplete: true, lastSyncedAt: '2026-06-01T12:00:00.000Z' },
            backfillDays: 30,
            onActivitiesSaved: (saved) => {
                expect(saved).toEqual(summary);
                callsWhenSaved.push(fetchMock.mock.calls.length);
            },
        });

        expect(callsWhenSaved).toEqual([2]);
        expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
    });

    it('fetches from the proxy then persists, returning the summary', async () => {
        const summary = { mode: 'backfill', activitiesUpserted: 3, lastSyncedAt: '2026-06-02T12:00:00.000Z' };
        fetchMock
            .mockResolvedValueOnce(
                jsonResponse(200, { status: 'success', data: [{ activityId: 1 }, { activityId: 2 }] }),
            )
            .mockResolvedValueOnce(jsonResponse(200, { data: summary }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: true, summary });
        // First call hits the proxy, second hits the SvelteKit persist endpoint with the activities + mode.
        const persistBody = JSON.parse(fetchMock.mock.calls[1][1].body);
        expect(fetchMock.mock.calls[1][0]).toContain(`/api/user/${userId}/garmin/sync`);
        expect(persistBody.activities).toHaveLength(2);
        expect(persistBody.mode).toBe('backfill');
    });

    it('renews the session silently and retries the window, so the athlete sees nothing', async () => {
        const summary = { mode: 'backfill', activitiesUpserted: 1, lastSyncedAt: 'x' };
        fetchMock
            .mockResolvedValueOnce(jsonResponse(500, { code: 'INVALID_TOKEN', message: 'No valid token found' }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', sessionToken: 'sess-token-fresh' }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { data: summary }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: true, summary });
        expect(fetchMock.mock.calls[1][0]).toContain(`/api/user/${userId}/garmin/session/refresh`);
        // The rejected token is reported so the server can hand back a session another request minted.
        expect(JSON.parse(fetchMock.mock.calls[1][1].body).staleToken).toBe(sessionToken);
        // The retry must carry the NEW token: reusing the refused one would fail every later window.
        expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer sess-token-fresh');
    });

    it('surfaces INVALID_TOKEN only after a renewal was refused, and never persists', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(500, { code: 'INVALID_TOKEN', message: 'No valid token found' }))
            .mockResolvedValueOnce(jsonResponse(401, { code: 'REAUTH_REQUIRED', message: 'authorization dead' }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'INVALID_TOKEN', message: expect.any(String) });
        expect(fetchMock).toHaveBeenCalledTimes(2); // never reached the persist call
    });

    it('reports RATE_LIMITED without attempting a renewal, so a throttle never prompts for a password', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(429, { code: 'RATE_LIMITED', message: 'Garmin rate limit' }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'RATE_LIMITED', message: expect.any(String) });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('renews at most once per sync, so a dead authorization cannot become a refresh loop', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(500, { code: 'INVALID_TOKEN', message: 'No valid token found' }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', sessionToken: 'sess-token-fresh' }))
            .mockResolvedValueOnce(jsonResponse(500, { code: 'INVALID_TOKEN', message: 'No valid token found' }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'INVALID_TOKEN', message: expect.any(String) });
        expect(fetchMock).toHaveBeenCalledTimes(3); // proxy, refresh, retry — then it gives up
    });

    it('persists an empty list for a genuinely empty window', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'backfill', activitiesUpserted: 0, lastSyncedAt: 'x' } }),
            );

        await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        const persistBody = JSON.parse(fetchMock.mock.calls[1][1].body);
        expect(persistBody.activities).toEqual([]);
    });

    // A `backfill` persist marks the backfill complete, so "no data field" must not read as "no
    // activities" — that would close the window over a gap no later sync goes back to fill.
    it('fails the sync when a window returns 200 without a data array', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: null }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'PROXY_ERROR', message: 'Garmin returned an unreadable window' });
        expect(fetchMock).toHaveBeenCalledTimes(1); // never reached the persist call
    });

    it('fails the sync when a window returns 200 with an empty body', async () => {
        fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'PROXY_ERROR', message: 'Garmin returned an unreadable window' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('reports GARMIN_TIMEOUT when the proxy gives up on Garmin', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse(504, { code: 'GARMIN_SERVICE_ERROR', message: 'Garmin service timed out' }),
        );

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 60 });

        expect(result).toEqual({ ok: false, code: 'GARMIN_TIMEOUT', message: 'Garmin service timed out' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('reports PROXY_ERROR when the proxy answers with a non-JSON body', async () => {
        fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 60 });

        expect(result).toEqual({ ok: false, code: 'PROXY_ERROR', message: 'Garmin service error' });
    });

    it('splits a backfill into month-sized proxy calls and merges the activities', async () => {
        // 120-day backfill -> 4 windows, then one persist call.
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 2 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 3 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 4 }] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'backfill', activitiesUpserted: 4, lastSyncedAt: 'x' } }),
            );

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 120 });

        expect(result.ok).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(5);
        const persistBody = JSON.parse(fetchMock.mock.calls[4][1].body);
        expect(persistBody.activities).toHaveLength(4);
    });

    it('reports progress after each completed window', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 2 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 3 }] }))
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 4 }] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'backfill', activitiesUpserted: 4, lastSyncedAt: 'x' } }),
            );
        const onProgress = vi.fn();

        await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 120, onProgress });

        expect(onProgress.mock.calls).toEqual([
            [1, 4],
            [2, 4],
            [3, 4],
            [4, 4],
        ]);
    });

    it('reports a single window for an incremental sync, so callers need no special case', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'incremental', activitiesUpserted: 0, lastSyncedAt: 'x' } }),
            );
        const onProgress = vi.fn();

        await runProxySync({
            userId,
            garminEmail,
            sessionToken,
            syncState: { backfillComplete: true, lastSyncedAt: '2026-06-01T00:00:00.000Z' },
            backfillDays: 120,
            onProgress,
        });

        expect(onProgress.mock.calls).toEqual([[1, 1]]);
    });

    it('keeps an incremental sync as a single proxy call', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(
                jsonResponse(200, { data: { mode: 'incremental', activitiesUpserted: 1, lastSyncedAt: 'x' } }),
            );

        await runProxySync({
            userId,
            garminEmail,
            sessionToken,
            syncState: { backfillComplete: true, lastSyncedAt: '2026-06-01T00:00:00.000Z' },
            backfillDays: 120,
        });

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('never persists a partially fetched backfill', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(500, { code: 'GARMIN_SERVICE_ERROR', message: 'Garmin exploded' }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 120 });

        expect(result).toEqual({ ok: false, code: 'PROXY_ERROR', message: 'Garmin exploded' });
        expect(fetchMock).toHaveBeenCalledTimes(2); // stopped at the failed window, never persisted
    });

    it('reports STALE_STATE when the persist endpoint rejects the mode', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(200, { status: 'success', data: [{ activityId: 1 }] }))
            .mockResolvedValueOnce(jsonResponse(409, { code: 'STALE_STATE', message: 'Sync state changed' }));

        const result = await runProxySync({ userId, garminEmail, sessionToken, syncState, backfillDays: 30 });

        expect(result).toEqual({ ok: false, code: 'STALE_STATE', message: expect.any(String) });
    });

    describe('scoring runs against athlete zones', () => {
        const detail = { activityId: 7, samples: [{ timestampSec: 0, heartRate: 150 }] };
        const summary = {
            mode: 'incremental',
            activitiesUpserted: 2,
            lastSyncedAt: '2026-06-02T12:00:00.000Z',
            runsNeedingDetail: ['7', '8'],
        };
        const incremental = { backfillComplete: true, lastSyncedAt: '2026-06-01T12:00:00.000Z' };

        it('fetches each run detail via the proxy and posts it back to be scored', async () => {
            fetchMock
                .mockResolvedValueOnce(jsonResponse(200, { data: [] }))
                .mockResolvedValueOnce(jsonResponse(200, { data: summary }))
                .mockResolvedValueOnce(jsonResponse(200, { data: detail }))
                .mockResolvedValueOnce(jsonResponse(200, { data: { scored: true } }))
                .mockResolvedValueOnce(jsonResponse(200, { data: { ...detail, activityId: 8 } }))
                .mockResolvedValueOnce(jsonResponse(200, { data: { scored: true } }));
            const onScoringProgress = vi.fn();

            const result = await runProxySync({
                userId,
                garminEmail,
                sessionToken,
                syncState: incremental,
                backfillDays: 30,
                onScoringProgress,
            });

            expect(result).toEqual({ ok: true, summary });
            expect(fetchMock.mock.calls[2][0]).toContain('/api/garmin-activity-detail');
            expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ activityId: 7 });
            expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe(`Bearer ${sessionToken}`);
            expect(fetchMock.mock.calls[3][0]).toBe(`/api/user/${userId}/garmin/activity-detail`);
            expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ garminActivityId: '7', detail });
            expect(onScoringProgress).toHaveBeenLastCalledWith(2, 2);
        });

        it('skips a run whose detail fetch fails and keeps the sync successful', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            fetchMock
                .mockResolvedValueOnce(jsonResponse(200, { data: [] }))
                .mockResolvedValueOnce(jsonResponse(200, { data: summary }))
                .mockResolvedValueOnce(jsonResponse(502, { code: 'GARMIN_SERVICE_ERROR', message: 'down' }))
                .mockResolvedValueOnce(jsonResponse(200, { data: detail }))
                .mockResolvedValueOnce(jsonResponse(200, { data: { scored: true } }));

            const result = await runProxySync({
                userId,
                garminEmail,
                sessionToken,
                syncState: incremental,
                backfillDays: 30,
            });

            expect(result.ok).toBe(true);
            expect(fetchMock).toHaveBeenCalledTimes(5);
            expect(JSON.parse(fetchMock.mock.calls[4][1].body).garminActivityId).toBe('8');
            warn.mockRestore();
        });

        it('stops scoring when the session is refused after a renewal was already used', async () => {
            fetchMock
                .mockResolvedValueOnce(jsonResponse(401, { code: 'INVALID_TOKEN', message: 'expired' }))
                .mockResolvedValueOnce(jsonResponse(200, { status: 'success', sessionToken: 'sess-token-fresh' }))
                .mockResolvedValueOnce(jsonResponse(200, { data: [] }))
                .mockResolvedValueOnce(jsonResponse(200, { data: summary }))
                .mockResolvedValueOnce(jsonResponse(401, { code: 'INVALID_TOKEN', message: 'expired' }));

            const result = await runProxySync({
                userId,
                garminEmail,
                sessionToken,
                syncState: incremental,
                backfillDays: 30,
            });

            expect(result.ok).toBe(true);
            expect(fetchMock).toHaveBeenCalledTimes(5);
            expect(fetchMock.mock.calls[4][1].headers.Authorization).toBe('Bearer sess-token-fresh');
        });
    });
});
