// The goal race (spec #479): the plan's own race, on the last day of the horizon. Derived on read like
// a tune-up fixture, never a planned session: it has no planned load and cannot be edited or skipped.
import { addDays } from '$lib/utils/iso-week';

export interface GoalRace {
    /** Race day is the plan's end: a goal edited on the profile does not move the plan. */
    date: string;
    name: string | null;
    distanceM: number | null;
    targetTimeSec: number | null;
}

/** Days before the race that carry no long run. */
export const NO_LONG_RUN_DAYS = 6;
/** Days before the race that carry no key session. */
export const NO_KEY_SESSION_DAYS = 2;

/** The race a plan ends on, or null when its goal is not a dated race. */
export function goalRaceOf(
    goal: {
        goalType: string;
        targetEventDate: Date | null;
        targetEventName: string | null;
        targetDistanceM: number | null;
        targetTimeSec: number | null;
    },
    planEndDate: string,
): GoalRace | null {
    if (goal.goalType !== 'RACE' || !goal.targetEventDate) return null;
    return {
        date: planEndDate,
        name: goal.targetEventName,
        distanceM: goal.targetDistanceM,
        targetTimeSec: goal.targetTimeSec,
    };
}

/** The pace the target time asks for; null when the goal lacks a time or a distance. */
export function targetPaceSecPerKm(race: Pick<GoalRace, 'distanceM' | 'targetTimeSec'>): number | null {
    return race.distanceM && race.targetTimeSec ? (race.targetTimeSec * 1000) / race.distanceM : null;
}

/** Whether days up to `to` are written around the race: it is in them, or just after them. */
export function raceShapes(race: GoalRace | null | undefined, from: string, to: string): race is GoalRace {
    return race != null && race.date >= from && race.date <= addDays(to, NO_KEY_SESSION_DAYS);
}
