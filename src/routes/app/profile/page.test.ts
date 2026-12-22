import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writable } from 'svelte/store';

const nav = vi.hoisted(() => ({ invalidateAll: vi.fn(async () => undefined) }));
vi.mock('$app/navigation', () => nav);
const goal = (id: string) => ({
    id,
    goalType: 'RACE',
    targetEventName: id,
    targetEventDate: '2027-05-16',
    targetDistanceM: 21097,
    targetTimeSec: null,
    priority: 1,
    notes: null,
});
const page = writable({ url: new URL('http://localhost/app/profile'), data: {} });
vi.mock('$app/stores', () => ({ page: { subscribe: (run: never) => page.subscribe(run) } }));
const toast = vi.hoisted(() => ({ trigger: vi.fn() }));
vi.mock('@skeletonlabs/skeleton', async (original) => ({
    ...(await original<object>()),
    getToastStore: () => toast,
}));

import ProfilePage from './+page.svelte';

const names = () => screen.queryAllByText(/— goal-/).map((el) => el.textContent?.match(/goal-\w/)?.[0]);
const archive = (index: number) => fireEvent.click(screen.getAllByRole('button', { name: 'Archive' })[index]);
/** A fetch the test answers when it wants to. */
function pendingFetch() {
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))),
    );
    return answers;
}

describe('profile page: archive a goal', () => {
    beforeEach(() => {
        page.update((p) => ({
            ...p,
            data: { user: { id: 'user-1' }, profile: null, goals: ['goal-a', 'goal-b', 'goal-c'].map(goal) },
        }));
    });
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('removes the goal before the server answers', async () => {
        const answers = pendingFetch();
        render(ProfilePage);
        await archive(1);
        expect(names()).toEqual(['goal-a', 'goal-c']);
        expect(fetch).toHaveBeenCalledWith('/api/user/user-1/running-goals/goal-b', { method: 'DELETE' });
        expect(toast.trigger).not.toHaveBeenCalled();

        answers[0](new Response('{}'));
        await waitFor(() => expect(nav.invalidateAll).toHaveBeenCalledOnce());
        expect(names()).toEqual(['goal-a', 'goal-c']);
        expect(toast.trigger).toHaveBeenCalledWith(expect.objectContaining({ message: 'Goal archived' }));
    });

    it('puts the goal back in its place when the request fails', async () => {
        const answers = pendingFetch();
        render(ProfilePage);
        await archive(1);
        answers[0](new Response('{}', { status: 500 }));
        await waitFor(() => expect(names()).toEqual(['goal-a', 'goal-b', 'goal-c']));
        expect(toast.trigger).toHaveBeenCalledWith(expect.objectContaining({ message: 'Failed to archive goal' }));
        expect(nav.invalidateAll).not.toHaveBeenCalled();
    });

    it('keeps two archives apart when only one fails', async () => {
        const answers = pendingFetch();
        render(ProfilePage);
        await archive(0);
        await archive(0);
        expect(names()).toEqual(['goal-c']);
        answers[0](new Response('{}', { status: 500 }));
        answers[1](new Response('{}'));
        await waitFor(() => expect(nav.invalidateAll).toHaveBeenCalledOnce());
        expect(names()).toEqual(['goal-a', 'goal-c']);
    });
});
