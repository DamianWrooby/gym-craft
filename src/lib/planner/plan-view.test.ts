import { describe, expect, it } from 'vitest';
import { budgetBarState, formatVolume, toPlanView, type StoredPlan } from './plan-view';

const week = (startDate: string, endDate: string, generation: 'PENDING' | 'GENERATED' | 'FAILED' = 'PENDING') => ({
    id: `week-${startDate}`,
    startDate,
    endDate,
    inHorizonDays: 7,
    generation,
    isCutback: false,
    isTaper: false,
    timeTrialDistanceM: null,
    volumeTarget: 200,
    volumeUnit: 'MINUTES' as const,
    strengthSessionTarget: 2,
    sessions: [],
    request: null,
    budget: { struck: false, recoveryBudget: null, chronicLoad: null, chronicFallbackShare: null, absence: null },
    conflict: null,
    decision: null,
});

const plan: StoredPlan = {
    id: 'p1',
    startDate: '2026-10-12',
    endDate: '2026-11-01',
    goalId: 'g1',
    goalName: 'City Half',
    goalRace: null,
    goalDate: null,
    rationale: null,
    phases: [
        {
            ordinal: 0,
            name: 'Lead-in (GymCraft)',
            intent: 'x',
            source: 'LEAD_IN',
            school: 'DANIELS',
            startDate: '2026-10-12',
            endDate: '2026-10-18',
            weeks: [week('2026-10-12', '2026-10-18', 'GENERATED')],
        },
        {
            ordinal: 1,
            name: 'Final Quality',
            intent: 'y',
            source: 'SCHOOL',
            school: 'DANIELS',
            startDate: '2026-10-19',
            endDate: '2026-11-01',
            weeks: [week('2026-10-19', '2026-10-25'), week('2026-10-26', '2026-11-01', 'FAILED')],
        },
    ],
};

describe('toPlanView', () => {
    it('numbers weeks across phases, finds the current week and the school from its phases', () => {
        const v = toPlanView(plan, [], '2026-10-21');
        expect(v.weeks.map((w) => [w.index, w.phaseOrdinal, w.generation])).toEqual([
            [0, 0, 'GENERATED'],
            [1, 1, 'PENDING'],
            [2, 1, 'FAILED'],
        ]);
        expect(v.phases[1].weekIndexes).toEqual([1, 2]);
        expect(v.currentWeekIndex).toBe(1);
        expect(v.school.name).toBe('Daniels');
    });

    it('carries taper and time-trial facts through to the view', () => {
        const withTrial: StoredPlan = {
            ...plan,
            phases: [
                {
                    ...plan.phases[0],
                    weeks: [{ ...plan.phases[0].weeks[0], isTaper: true, timeTrialDistanceM: 5000 }],
                },
                plan.phases[1],
            ],
        };
        expect(toPlanView(withTrial, [], '2026-10-12').weeks[0]).toMatchObject({
            isTaper: true,
            timeTrialDistanceM: 5000,
        });
    });

    it('offers a pull for the next unwritten week, listing unconfirmed past sessions', () => {
        const session = (id: string, scheduledDate: string, status: 'PLANNED' | 'DONE') => ({
            id,
            kind: 'RUNNING' as const,
            scheduledDate,
            sequence: 0,
            status,
            plannedLoad: 50,
            loadMethod: 'LABEL_TABLE' as const,
            staleAnchor: false,
            activityId: null,
            notConfirmed: false,
            addedByAthlete: false,
            body: { bodyVersion: 1 } as never,
        });
        const written = structuredClone(plan);
        written.phases[0].weeks[0].request = { id: 'r1', status: 'DONE', retriesLeft: 2 };
        written.phases[0].weeks[0].sessions = [
            session('s1', '2026-10-13', 'PLANNED'),
            session('s2', '2026-10-15', 'DONE'),
            session('s3', '2026-10-17', 'PLANNED'),
        ];
        const v = toPlanView(written, [], '2026-10-16');
        expect(v.pull?.weekIndex).toBe(1);
        expect(v.pull?.unconfirmed.map((s) => s.id)).toEqual(['s1']);

        written.phases[1].weeks[0].request = { id: 'r2', status: 'PENDING', retriesLeft: 2 };
        expect(toPlanView(written, [], '2026-10-16').pull).toBeNull();
    });

    it('has no current week outside the horizon', () => {
        expect(toPlanView(plan, [], '2026-11-02').currentWeekIndex).toBeNull();
    });

    it('derives tune-up fixtures from other dated goals', () => {
        const v = toPlanView(
            plan,
            [{ id: 'g2', date: '2026-10-24', name: 'Parkrun PB', distanceM: 5000 }],
            '2026-10-12',
        );
        expect(v.fixtures).toEqual([
            { goalId: 'g2', date: '2026-10-24', name: 'Parkrun PB', distanceM: 5000, weekIndex: 1 },
        ]);
    });
});

describe('formatVolume', () => {
    it.each([
        [45, 'MINUTES', '45 min'],
        [200, 'MINUTES', '3 h 20 min'],
        [46000, 'METRES', '46 km'],
        [40500, 'METRES', '40.5 km'],
    ] as const)('%i %s → %s', (value, unit, expected) => {
        expect(formatVolume(value, unit)).toBe(expected);
    });
});

describe('school-fit evidence', () => {
    it('counts weeks kept over budget apart from weeks still over after an answer', () => {
        const asked = (decision: 'KEPT' | 'DROPPED' | 'DOWNGRADED', stillOver: number, ownSessions = false) => ({
            ...week('2026-10-19', '2026-10-25', 'GENERATED'),
            decision,
            conflict: { placement: null, budget: { kind: 'ASK', stillOver, ownSessions } } as never,
        });
        const weeks = [
            asked('KEPT', 0),
            asked('DROPPED', 5),
            asked('DOWNGRADED', 7),
            asked('DROPPED', 0),
            asked('DROPPED', 5, true),
        ];
        const view = toPlanView({ ...plan, phases: [{ ...plan.phases[1], weeks }] }, [], '2026-10-21');
        expect([view.keptWeeks, view.stillOverWeeks]).toEqual([1, 2]);
    });
});

describe('budgetBarState', () => {
    const session = (status: 'PLANNED' | 'DONE' | 'SKIPPED', plannedLoad: number) => ({
        id: `s-${status}`,
        kind: 'STRENGTH' as const,
        scheduledDate: '2026-10-13',
        sequence: 0,
        status,
        plannedLoad,
        loadMethod: 'DURATION' as const,
        staleAnchor: false,
        activityId: null,
        notConfirmed: false,
        addedByAthlete: false,
        body: { bodyVersion: 1, title: 'Lift', template: 't', heavy: false, durationMin: 45, exercises: [] },
    });

    it('counts a manual done and drops a skipped session from the planned total', () => {
        const state = budgetBarState({
            budget: { struck: true, recoveryBudget: 500, chronicLoad: 50, chronicFallbackShare: 0, absence: null },
            sessions: [session('DONE', 90), session('PLANNED', 60), session('SKIPPED', 200)],
            decision: null,
        });
        expect(state).toMatchObject({ kind: 'within', evaluation: { plannedTotal: 150, remainder: 350 } });
    });
});

describe('toPlanView: goal race', () => {
    const goalRace = { date: '2026-11-01', name: 'City Half', distanceM: 21097, targetTimeSec: 6300 };
    const racing = { ...plan, goalRace, goalDate: '2026-11-01' };

    it('carries the race, and no moved date while goal and plan agree', () => {
        const v = toPlanView(racing, [], '2026-10-21');
        expect(v.goalRace).toEqual(goalRace);
        expect(v.movedGoalDate).toBeNull();
    });

    it('reports a goal date the plan did not follow, until race day', () => {
        const moved = { ...racing, goalDate: '2026-11-08' };
        expect(toPlanView(moved, [], '2026-10-21').movedGoalDate).toBe('2026-11-08');
        expect(toPlanView(moved, [], '2026-11-01').movedGoalDate).toBeNull();
    });

    it('never pulls again a week written without a request', () => {
        const [first, second] = plan.phases;
        const empty = {
            ...plan,
            phases: [first, { ...second, weeks: [week('2026-10-19', '2026-10-25', 'GENERATED')] }],
        };
        expect(toPlanView(empty, [], '2026-10-14').pull).toBeNull();
    });
});
