import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => ({ refreshPlan: vi.fn(async () => undefined) }));
vi.mock('$lib/planner/refresh-plan', () => refresh);
vi.mock('$env/static/public', () => ({ PUBLIC_APP_ENV: 'development' }));
const modal = vi.hoisted(() => ({ trigger: vi.fn() }));
vi.mock('@skeletonlabs/skeleton', async (original) => ({
    ...(await original<object>()),
    getModalStore: () => modal,
}));

import type { PlanViewSession, PlanViewWeek } from '$lib/planner/plan-view';
import { discardDraft, sessionDrafts, withDrafts } from '$lib/planner/session-drafts';
import SessionCard from './SessionCard.svelte';

const session: PlanViewSession = {
    id: 'own',
    kind: 'OTHER',
    scheduledDate: '2026-10-13',
    sequence: 0,
    status: 'PLANNED',
    plannedLoad: 45,
    loadMethod: 'ATHLETE_ESTIMATE',
    staleAnchor: false,
    activityId: null,
    notConfirmed: false,
    addedByAthlete: true,
    body: { bodyVersion: 1, title: 'Lake loop', modality: 'ride', durationMin: 45, effort: 'easy' },
};
const other = { ...session, id: 'other' };
const week = { id: 'week-1', sessions: [session, other] };
const show = (changes: Partial<PlanViewSession> = {}) =>
    render(SessionCard, {
        session: { ...session, ...changes },
        schoolId: null,
        actions: { userId: 'user-1', week: week as unknown as PlanViewWeek, school: null, activities: null },
    });
const deleteButton = () => screen.queryByRole('button', { name: 'Delete session' });
const shownIds = () => withDrafts(week, get(sessionDrafts)).sessions.map((s) => s.id);

let answer: (response: Response) => void;
const fetchMock = vi.fn();
beforeEach(() => {
    fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
    cleanup();
    get(sessionDrafts).forEach((d) => discardDraft(d.key));
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

async function clickDelete(confirmed: boolean) {
    await fireEvent.click(deleteButton()!);
    modal.trigger.mock.lastCall![0].response(confirmed);
}

it.each<[string, Partial<PlanViewSession>, boolean]>([
    ['one the athlete added', {}, true],
    ['a skipped one', { status: 'SKIPPED' }, true],
    ['one the plan wrote', { addedByAthlete: false }, false],
    ['a done one', { status: 'DONE' }, false],
    ['a linked one', { status: 'DONE', activityId: 'a-1' }, false],
])('offers to delete %s: %j → %s', (_, changes, offered) => {
    show(changes);
    expect(deleteButton() != null).toBe(offered);
});

it('deletes only after a confirmation', async () => {
    show();
    await clickDelete(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(shownIds()).toEqual(['own', 'other']);
});

it('hides the session at once and sends one request', async () => {
    show();
    await clickDelete(true);
    modal.trigger.mock.lastCall![0].response(true);
    expect(shownIds()).toEqual(['other']);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.lastCall).toMatchObject(['/api/user/user-1/plan/sessions/own', { method: 'DELETE' }]);
    answer(new Response('{"data":{}}'));
    await waitFor(() => expect(get(sessionDrafts)).toEqual([]));
    expect(refresh.refreshPlan).toHaveBeenCalledOnce();
});

it('brings it back with the error, which the next action clears', async () => {
    show();
    await clickDelete(true);
    answer(new Response('{"message":"Server says no"}', { status: 409 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server says no');
    expect(shownIds()).toEqual(['own', 'other']);
    expect(screen.queryByLabelText('Title')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Skip session' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('article')).toHaveAttribute('data-status', 'SKIPPED');
});
