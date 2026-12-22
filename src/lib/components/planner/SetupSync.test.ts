import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ invalidateAll: vi.fn(async () => undefined) }));
vi.mock('$app/navigation', () => nav);
const proxy = vi.hoisted(() => ({ runProxySync: vi.fn() }));
vi.mock('$lib/garmin/run-proxy-sync', () => proxy);
const login = vi.hoisted(() => ({ withGarminLogin: vi.fn() }));
vi.mock('$lib/garmin/garmin-login', () => login);
vi.mock('$lib/garmin/garmin-login-modal', () => ({ askGarminCredentials: vi.fn(), askGarminMfaCode: vi.fn() }));
vi.mock('@skeletonlabs/skeleton', async (original) => ({ ...(await original<object>()), getModalStore: () => ({}) }));

import SetupSync from './SetupSync.svelte';

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const garmin = {
    email: 'athlete@example.com',
    sessionToken: 'token',
    lastSyncedAt: '2026-10-09T12:00:00.000Z',
    backfillComplete: true,
};
const props = { userId: 'user-1', garmin, backfillDays: 60, hasRecentVolume: true, syncing: true };
const summary = { mode: 'incremental', activitiesUpserted: 7, lastSyncedAt: '2026-10-29T12:00:00.000Z' };
const failure = (code: string) => ({ ok: false, code, message: 'raw' });

describe('SetupSync', () => {
    it('syncs from the last sync point, then reloads the activities', async () => {
        proxy.runProxySync.mockImplementation(async (args) => {
            args.onActivitiesSaved(summary);
            return { ok: true, summary };
        });
        render(SetupSync, props);
        expect(screen.getByRole('status')).toHaveTextContent('Syncing your Garmin activities');
        expect(await screen.findByText('Activities imported: 7.')).toBeInTheDocument();
        expect(proxy.runProxySync).toHaveBeenCalledWith(
            expect.objectContaining({
                garminEmail: garmin.email,
                sessionToken: 'token',
                syncState: { backfillComplete: true, lastSyncedAt: garmin.lastSyncedAt },
            }),
        );
        expect(nav.invalidateAll).toHaveBeenCalledOnce();
    });

    it('opens the horizon once the activities are saved, before the runs are scored', async () => {
        proxy.runProxySync.mockImplementation((args) => {
            args.onActivitiesSaved(summary);
            return new Promise(() => undefined);
        });
        render(SetupSync, props);
        expect(await screen.findByText('Activities imported: 7.')).toBeInTheDocument();
    });

    it('does nothing when the sync is fresh', () => {
        render(SetupSync, { ...props, syncing: false });
        expect(proxy.runProxySync).not.toHaveBeenCalled();
        expect(screen.queryByRole('status')).toBeNull();
    });

    it.each([
        ['INVALID_TOKEN', 'Garmin needs you to sign in again.'],
        ['RATE_LIMITED', 'Garmin is rate limiting requests'],
        ['GARMIN_TIMEOUT', 'Garmin took too long'],
        ['PROXY_ERROR', 'Sync failed.'],
    ])('warns without a login prompt on %s and lets the athlete go on', async (code, text) => {
        proxy.runProxySync.mockResolvedValue(failure(code));
        render(SetupSync, props);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(text);
        expect(alert).toHaveTextContent('You can go on, but your last sync was');
        expect(screen.queryByText(/Syncing your Garmin/)).toBeNull();
        expect(login.withGarminLogin).not.toHaveBeenCalled();
    });

    it('offers the Garmin login on retry', async () => {
        proxy.runProxySync.mockResolvedValue(failure('INVALID_TOKEN'));
        login.withGarminLogin.mockImplementation(async (_user, action) => {
            proxy.runProxySync.mockImplementation(async (args) => {
                args.onActivitiesSaved(summary);
                return { ok: true, summary };
            });
            return action({ sessionToken: 'new', email: 'new@example.com' });
        });
        render(SetupSync, props);
        await fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('Activities imported: 7.')).toBeInTheDocument();
        expect(proxy.runProxySync).toHaveBeenLastCalledWith(
            expect.objectContaining({ garminEmail: 'new@example.com', sessionToken: 'new' }),
        );
    });

    it('reads the activities another tab just synced', async () => {
        proxy.runProxySync.mockResolvedValue(failure('STALE_STATE'));
        render(SetupSync, props);
        await waitFor(() => expect(nav.invalidateAll).toHaveBeenCalledOnce());
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says the volume is a default without Garmin, and stays quiet when the athlete cancels', async () => {
        const unlinked = { email: null, sessionToken: null, lastSyncedAt: null, backfillComplete: false };
        login.withGarminLogin.mockResolvedValue(failure('LOGIN_CANCELLED'));
        render(SetupSync, { ...props, garmin: unlinked, hasRecentVolume: false, syncing: false });
        expect(proxy.runProxySync).not.toHaveBeenCalled();
        expect(screen.getByRole('status')).toHaveTextContent('starts from a default volume');
        await fireEvent.click(screen.getByRole('button', { name: 'Connect Garmin' }));
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('starts from a default volume'));
        expect(screen.queryByText(/sign in again/)).toBeNull();
    });
});
