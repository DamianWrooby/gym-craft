import { describe, expect, it } from 'vitest';
import { SCHOOLS } from '$lib/planner/schools/catalogue';
import { buildWeekPrompt, type WeekPromptInput } from './week-prompt';

const everyDay = { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, sun: true };

const prompt = (from: string, availability: WeekPromptInput['availability'] = everyDay, sameDaySessions = true) =>
    buildWeekPrompt({
        school: SCHOOLS[0],
        phase: { name: 'Base', intent: 'Build', source: 'SCHOOL' },
        week: {
            startDate: '2026-10-26',
            from,
            to: '2026-11-01',
            isCutback: false,
            isTaper: false,
            volumeTarget: 60,
            volumeUnit: 'MINUTES',
            strengthSessionTarget: 2,
            timeTrialDistanceM: null,
        },
        availability,
        longRunDay: 6,
        sameDaySessions,
        anchor: null,
    }).user;

describe('buildWeekPrompt: strength sessions', () => {
    it('states the same-day rule only when the athlete keeps lifts and runs apart', () => {
        expect(prompt('2026-10-26')).not.toContain('on the same day');
        expect(prompt('2026-10-26', everyDay, false)).toContain('on the same day');
    });

    it('keeps the target when the week has room', () => {
        expect(prompt('2026-10-26')).toContain('Strength sessions: exactly 2.');
    });

    it('asks for no lift when only the long-run day is left in the week', () => {
        expect(prompt('2026-11-01')).toContain('Strength sessions: exactly 0.');
    });

    it('caps the target at the training days other than the long-run day', () => {
        expect(prompt('2026-10-31')).toContain('Strength sessions: exactly 1.');
    });

    it('does not count a day the athlete cannot train', () => {
        expect(prompt('2026-10-31', { ...everyDay, sat: false })).toContain('Strength sessions: exactly 0.');
    });
});

describe('buildWeekPrompt: distance steps', () => {
    const anchor = {
        provenance: 'RACE_RESULT',
        sourceId: 'r1',
        date: '2026-10-01',
        distanceM: 10000,
        timeSec: 2700,
        stale: false,
    } as unknown as WeekPromptInput['anchor'];
    const withSchool = (id: string, a: WeekPromptInput['anchor']) =>
        buildWeekPrompt({
            school: SCHOOLS.find((s) => s.id === id)!,
            phase: { name: 'Base', intent: 'Build', source: 'SCHOOL' },
            week: {
                startDate: '2026-10-26',
                from: '2026-10-26',
                to: '2026-11-01',
                isCutback: false,
                isTaper: false,
                volumeTarget: 60,
                volumeUnit: 'MINUTES',
                strengthSessionTarget: 2,
                timeTrialDistanceM: null,
            },
            availability: everyDay,
            longRunDay: 6,
            sameDaySessions: true,
            anchor: a,
        }).user;

    it('allows distanceM only on labels that have a pace (heart-rate labels cannot be costed by distance)', () => {
        const text = withSchool('PFITZINGER', anchor);
        const line = text.split('\n').find((l) => l.startsWith('distanceM is allowed only'))!;
        expect(line).toBeDefined();
        expect(line).toContain('MP, LT, VO2');
        expect(line.split(': ')[1].split(';')[0].split(', ')).toEqual(['MP', 'LT', 'VO2']);
        expect(text).toContain('every other label must use durationSec');
    });

    it('asks for durationSec everywhere without an anchor', () => {
        expect(withSchool('PFITZINGER', null)).toContain('every running step must use durationSec');
    });
});

describe('buildWeekPrompt: goal race', () => {
    const goalRace = { date: '2026-11-01', name: 'City Half', distanceM: 21097, targetTimeSec: 6300 };
    const raceWeek = (race: WeekPromptInput['goalRace'], over: Partial<WeekPromptInput['week']> = {}) =>
        buildWeekPrompt({
            school: SCHOOLS[0],
            phase: { name: 'Taper', intent: 'Freshen up', source: 'SCHOOL' },
            week: {
                startDate: '2026-10-26',
                from: '2026-10-26',
                to: '2026-11-01',
                isCutback: false,
                isTaper: true,
                volumeTarget: 60,
                volumeUnit: 'MINUTES',
                strengthSessionTarget: 2,
                timeTrialDistanceM: null,
                ...over,
            },
            availability: everyDay,
            longRunDay: 6,
            sameDaySessions: true,
            anchor: null,
            goalRace: race,
        });

    it('names the race and takes race day off the training days', () => {
        const input = raceWeek(goalRace);
        expect(input.raceDate).toBe('2026-11-01');
        expect(input.user).toContain('2026-11-01, City Half, 21.097 km, target 1:45:00');
        expect(input.user).not.toContain('2026-11-01 (Sunday)');
        expect(input.user).toContain('2026-10-31 (Saturday)');
    });

    it('offers no lift on the day before the race', () => {
        expect(raceWeek(goalRace, { from: '2026-10-31' }).user).toContain('Strength sessions: exactly 0.');
    });

    it('shapes the week that ends the day before a Monday race, without a long-run day', () => {
        const input = raceWeek({ ...goalRace, date: '2026-11-02' });
        expect(input.raceDate).toBe('2026-11-02');
        expect(input.user).toContain('2026-11-01 (Sunday)');
        expect(input.user).not.toContain('— long-run day');
    });

    it('says nothing in earlier weeks or without a race', () => {
        for (const race of [{ ...goalRace, date: '2026-11-15' }, null]) {
            const input = raceWeek(race);
            expect(input.raceDate).toBeNull();
            expect(input.user).not.toContain('Goal race');
            expect(input.user).toContain('— long-run day');
        }
    });
});
