import { describe, expect, it } from 'vitest';
import { goalRaceOf, raceShapes, targetPaceSecPerKm } from './goal-race';

const goal = {
    goalType: 'RACE',
    targetEventDate: new Date('2027-03-21T00:00:00Z'),
    targetEventName: 'City Half',
    targetDistanceM: 21097,
    targetTimeSec: 6300,
};

describe('goalRaceOf', () => {
    it('puts the race on the plan end, also when the goal was moved since', () => {
        expect(goalRaceOf(goal, '2027-03-14')).toEqual({
            date: '2027-03-14',
            name: 'City Half',
            distanceM: 21097,
            targetTimeSec: 6300,
        });
    });

    it('is null for an undated race and for a goal that is no race', () => {
        expect(goalRaceOf({ ...goal, targetEventDate: null }, '2027-03-21')).toBeNull();
        expect(goalRaceOf({ ...goal, goalType: 'BASE_BUILDING' }, '2027-03-21')).toBeNull();
    });
});

describe('raceShapes', () => {
    const race = goalRaceOf(goal, '2027-03-22')!; // a Monday

    it('covers the week that holds the race and the days just before it', () => {
        expect(raceShapes(race, '2027-03-22', '2027-03-22')).toBe(true);
        expect(raceShapes(race, '2027-03-15', '2027-03-21')).toBe(true);
    });

    it('leaves earlier weeks and plans without a race alone', () => {
        expect(raceShapes(race, '2027-03-08', '2027-03-14')).toBe(false);
        expect(raceShapes(null, '2027-03-15', '2027-03-21')).toBe(false);
    });
});

describe('targetPaceSecPerKm', () => {
    it('divides the target time by the distance, or gives null without either', () => {
        expect(targetPaceSecPerKm({ distanceM: 10000, targetTimeSec: 3000 })).toBe(300);
        expect(targetPaceSecPerKm({ distanceM: null, targetTimeSec: 3000 })).toBeNull();
        expect(targetPaceSecPerKm({ distanceM: 10000, targetTimeSec: null })).toBeNull();
    });
});
