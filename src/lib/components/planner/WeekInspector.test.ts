import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ invalidate: vi.fn(), invalidateAll: vi.fn() }));
vi.mock('$app/navigation', () => nav);
vi.mock('$env/static/public', () => ({ PUBLIC_APP_ENV: 'development' }));
vi.mock('@skeletonlabs/skeleton', async (original) => ({ ...(await original<object>()), getModalStore: () => ({}) }));

import { toPlanView, type PlanView, type PlanViewSession, type PlanViewWeek } from '$lib/planner/plan-view';
import type { GoalRace } from '$lib/planner/core/goal-race';
import { discardDraft, sessionDrafts } from '$lib/planner/session-drafts';
import { weekAnswers } from '$lib/planner/week-decisions';
import WeekInspector from './WeekInspector.svelte';

const ride = (id: string, title: string, scheduledDate: string): PlanViewSession => ({
    id,
    kind: 'OTHER',
    scheduledDate,
    sequence: 0,
    status: 'PLANNED',
    plannedLoad: 45,
    loadMethod: 'ATHLETE_ESTIMATE',
    staleAnchor: false,
    activityId: null,
    notConfirmed: false,
    addedByAthlete: false,
    body: { bodyVersion: 1, title, modality: 'ride', durationMin: 45, effort: 'easy' },
});

function planWith(
    sessions: PlanViewSession[],
    changes: Partial<PlanViewWeek> = {},
    goalRace: GoalRace | null = null,
): PlanView {
    const week = {
        id: 'week-1',
        startDate: '2026-10-12',
        endDate: '2026-10-18',
        inHorizonDays: 7,
        generation: 'GENERATED' as const,
        isCutback: false,
        isTaper: false,
        timeTrialDistanceM: null,
        volumeTarget: 200,
        volumeUnit: 'MINUTES' as const,
        strengthSessionTarget: 2,
        sessions,
        request: null,
        budget: { struck: false, recoveryBudget: null, chronicLoad: null, chronicFallbackShare: null, absence: null },
        conflict: null,
        decision: null,
        ...changes,
    };
    const phase = { ordinal: 0, name: 'Early Quality', intent: 'x', source: 'SCHOOL' as const, school: 'DANIELS' };
    const dates = { startDate: '2026-10-12', endDate: '2026-10-18' };
    return toPlanView(
        {
            id: 'p1',
            ...dates,
            goalId: 'g1',
            goalName: 'Half',
            goalRace,
            goalDate: goalRace?.date ?? null,
            rationale: null,
            phases: [{ ...phase, ...dates, weeks: [week] }],
        },
        [],
        '2026-10-13',
    );
}

let answers: ((response: Response) => void)[];
const ok = () => new Response('{"data":{}}');
const refused = (message: string) => new Response(JSON.stringify({ message }), { status: 400 });

function show(sessions: PlanViewSession[], changes: Partial<PlanViewWeek> = {}) {
    const view = render(WeekInspector, {
        plan: planWith(sessions, changes),
        index: 0,
        userId: 'user-1',
        proxySession: null,
    });
    // The reload after a save hands the page the server's sessions.
    const serverHas = (next: PlanViewSession[], changed: Partial<PlanViewWeek> = {}) =>
        nav.invalidate.mockImplementation(async () => view.component.$set({ plan: planWith(next, changed) }));
    return { serverHas };
}

const day = (index: number) =>
    within(within(screen.getByRole('list', { name: 'Sessions by day' })).getAllByRole('listitem')[index]);
const cards = () => screen.queryAllByRole('article').map((a) => a.getAttribute('aria-label'));
const doneCount = () => screen.getByRole('meter', { name: 'Sessions done' }).getAttribute('aria-valuemax');

async function openAddForm(title: string) {
    await fireEvent.click(screen.getByRole('button', { name: 'Add session' }));
    await fireEvent.input(screen.getByLabelText('Title'), { target: { value: title } });
}
const submit = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
    answers = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))),
    );
});
afterEach(() => {
    cleanup();
    get(sessionDrafts).forEach((d) => discardDraft(d.key));
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

describe('add a session', () => {
    it('shows it before the server answers, then the stored one, once', async () => {
        const { serverHas } = show([]);
        await openAddForm('Lake loop');
        await submit('Add session');
        expect(cards()).toEqual(['Lake loop']);
        expect(screen.getByRole('status')).toHaveTextContent('Saving');
        expect(screen.queryByLabelText('Title')).toBeNull();
        expect(doneCount()).toBe('1');

        serverHas([ride('stored', 'Lake loop', '2026-10-12')]);
        answers[0](ok());
        await waitFor(() => expect(get(sessionDrafts)).toEqual([]));
        expect(cards()).toEqual(['Lake loop']);
        expect(screen.queryByText('Saving…')).toBeNull();
        expect(nav.invalidateAll).not.toHaveBeenCalled();
    });

    it('takes it back on a failure and reopens the form with what was typed', async () => {
        const { serverHas } = show([]);
        await openAddForm('Lake loop');
        await fireEvent.input(screen.getByLabelText('Minutes'), { target: { value: '90' } });
        await submit('Add session');
        answers[0](refused('Server says no'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Server says no');
        expect(cards()).toEqual([]);
        expect(screen.getByLabelText('Title')).toHaveValue('Lake loop');
        expect(screen.getByLabelText('Minutes')).toHaveValue(90);

        serverHas([ride('stored', 'Lake loop', '2026-10-12')]);
        await fireEvent.click(screen.getAllByRole('button', { name: 'Add session' })[0]);
        expect(screen.queryByRole('alert')).toBeNull();
        answers[1](ok());
        await waitFor(() => expect(get(sessionDrafts)).toEqual([]));
        expect(cards()).toEqual(['Lake loop']);
    });

    it('rolls back when the network is down', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        show([]);
        await openAddForm('Lake loop');
        await submit('Add session');
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not add the session');
        expect(cards()).toEqual([]);
    });

    it.each([
        ['RUNNING', 'Run'],
        ['STRENGTH', 'Strength'],
    ])('shows a new %s session and keeps its minutes after a failure', async (kind, title) => {
        show([]);
        await fireEvent.click(screen.getByRole('button', { name: 'Add session' }));
        await fireEvent.change(screen.getByLabelText('Kind'), { target: { value: kind } });
        await fireEvent.input(screen.getByLabelText('Minutes'), { target: { value: '35' } });
        await submit('Add session');
        expect(cards()).toEqual([title]);
        answers[0](refused('no'));
        await screen.findByRole('alert');
        expect(screen.getByLabelText('Minutes')).toHaveValue(35);
    });
});

describe('edit a session', () => {
    async function moveToThursday() {
        await submit('Edit session');
        await fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-10-15' } });
        await submit('Save edit');
    }

    it('moves it to its new day at once and offers no second action meanwhile', async () => {
        const { serverHas } = show([ride('a', 'Ride', '2026-10-13')]);
        await moveToThursday();
        expect(day(1).queryByRole('article')).toBeNull();
        expect(day(3).getByRole('article')).toHaveAttribute('aria-busy', 'true');
        expect(day(3).queryByRole('button')).toBeNull();

        // An edited AI session comes back under a new id.
        serverHas([ride('b', 'Ride', '2026-10-15')]);
        answers[0](ok());
        await waitFor(() => expect(get(sessionDrafts)).toEqual([]));
        expect(cards()).toEqual(['Ride']);
        expect(day(3).getByRole('button', { name: 'Edit session' })).toBeInTheDocument();
        expect(fetch).toHaveBeenCalledOnce();
    });

    it('moves it back on a failure and reopens the edit', async () => {
        show([ride('a', 'Ride', '2026-10-13')]);
        await moveToThursday();
        answers[0](refused('This session changed meanwhile'));
        expect(await day(1).findByRole('alert')).toHaveTextContent('This session changed meanwhile');
        expect(day(3).queryByRole('article')).toBeNull();
        expect(day(1).getByLabelText('Day')).toHaveValue('2026-10-15');

        await fireEvent.click(day(1).getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(cards()).toEqual(['Ride']);
    });

    it('does not undo a mark on another card that is still being saved', async () => {
        show([ride('a', 'Ride A', '2026-10-13'), ride('b', 'Ride B', '2026-10-14')]);
        await fireEvent.click(day(1).getByRole('button', { name: 'Mark done' }));
        await fireEvent.click(day(2).getByRole('button', { name: 'Edit session' }));
        await submit('Save edit');
        expect(day(1).getByRole('article')).toHaveAttribute('data-status', 'DONE');
        expect(day(1).queryByRole('button')).toBeNull();
        answers[0](refused('no'));
        await waitFor(() => expect(day(1).getByRole('article')).toHaveAttribute('data-status', 'PLANNED'));
        expect(day(1).getByText('no')).toBeInTheDocument();
    });
});

describe('answer a budget ask', () => {
    const conflict: PlanViewWeek['conflict'] = {
        placement: null,
        budget: {
            kind: 'ASK',
            schoolFit: false,
            removed: [{ scheduledDate: '2026-10-13', sequence: 0 }],
            keySession: { scheduledDate: '2026-10-14', sequence: 0 },
            facts: {
                plannedTotal: 330,
                budget: 300,
                overspend: 30,
                stillOver: 30,
                removed: [{ title: 'Easy', plannedLoad: 20, cutKey: 'easy' }],
                offered: { title: 'Hard', plannedLoad: 118, options: ['DROP', 'DOWNGRADE', 'KEEP'] },
                cutOrder: ['easy'],
                protected: ['Long'],
                fallbackShare: 0,
            },
        },
    };
    const easy = ride('easy', 'Easy', '2026-10-13');
    const hard = ride('hard', 'Hard', '2026-10-14');
    const long = ride('long', 'Long', '2026-10-17');
    const all = [easy, hard, long];

    it.each([
        ['Drop Hard', [long]],
        ['Downgrade Hard one intensity step', [hard, long]],
        [/Keep the week/, all],
    ])('%s: shows the week the server will store', async (name, left) => {
        const { serverHas } = show(all, { conflict, decision: 'PENDING' });
        await fireEvent.click(screen.getByRole('button', { name }));
        expect(cards()).toEqual(left.map((s) => s.body.title));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent('Saving');

        serverHas(left, { conflict, decision: 'KEPT' });
        answers[0](ok());
        await waitFor(() => expect(get(weekAnswers)).toEqual({}));
        expect(screen.queryByText('Saving…')).toBeNull();
        expect(cards()).toEqual(left.map((s) => s.body.title));
        expect(fetch).toHaveBeenCalledOnce();
    });

    it('brings the question and the sessions back on a failure', async () => {
        show(all, { conflict, decision: 'PENDING' });
        await fireEvent.click(screen.getByRole('button', { name: 'Drop Hard' }));
        answers[0](refused('Server says no'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Server says no');
        expect(cards()).toEqual(['Easy', 'Hard', 'Long']);
        expect(screen.getByRole('button', { name: 'Drop Hard' })).toBeEnabled();
    });

    it('keeps a finished session when the week is rewritten', async () => {
        const placement = {
            removed: [],
            violations: ['Two key sessions fall on consecutive days'],
            cutOrder: ['easy'],
            protected: [],
            asked: { title: 'Hard', plannedLoad: 90, keySession: 'hard', options: ['DROP', 'REWRITE'] as const },
        };
        show([{ ...easy, status: 'DONE' }, long], {
            conflict: { placement, budget: null } as unknown as PlanViewWeek['conflict'],
            decision: 'PENDING',
        });
        await fireEvent.click(screen.getByRole('button', { name: 'Rewrite the week' }));
        expect(cards()).toEqual(['Easy']);
        answers[0](refused('no'));
        expect(await screen.findByRole('alert')).toHaveTextContent('no');
        expect(cards()).toEqual(['Easy', 'Long']);
    });
});

describe('record a time trial', () => {
    const run: PlanViewSession = {
        ...ride('tt', 'Time trial', '2026-10-13'),
        kind: 'RUNNING',
        body: {
            bodyVersion: 1,
            title: 'Time trial',
            keySession: null,
            reason: null,
            cutKey: null,
            steps: [{ label: 'E', distanceM: 5000 }],
        },
    };

    it('marks the run done at once and gives the typed time back on a failure', async () => {
        show([run], { timeTrialDistanceM: 5000 });
        await fireEvent.input(screen.getByLabelText('Minutes'), { target: { value: '22' } });
        await fireEvent.click(screen.getByRole('button', { name: 'Save the time-trial result' }));
        expect(screen.getByRole('article')).toHaveAttribute('data-status', 'DONE');
        expect(screen.queryByLabelText('Minutes')).toBeNull();
        answers[0](refused('no'));
        expect(await screen.findByText('no')).toBeInTheDocument();
        expect(screen.getByRole('article')).toHaveAttribute('data-status', 'PLANNED');
        expect(screen.getByLabelText('Minutes')).toHaveValue(22);
    });
});

describe('the goal race', () => {
    it('shows on race day with its target time and pace, in a week with no sessions', () => {
        const race = { date: '2026-10-18', name: 'City Half', distanceM: 21097, targetTimeSec: 6300 };
        render(WeekInspector, { plan: planWith([], {}, race), index: 0, userId: 'user-1', proxySession: null });
        const card = screen.getByRole('article', { name: 'Goal race' });
        expect(card.textContent).toContain('City Half');
        expect(card.textContent).toContain('1:45:00');
        expect(card.textContent).toContain('4:58 /km');
        expect(screen.getByText(/not counted in this week's budget/)).toBeTruthy();
    });
});
