// The prompt for one plan week's sessions (ADR 0014). Built entirely on the server and written to
// the AiRequest row; the browser only ever holds the row's id.
import { addDays, daysBetween } from '$lib/utils/iso-week';
import { WEEKDAYS, type AvailabilityMap } from '$lib/planner/wizard';
import type { SchoolDefinition, VolumeUnit } from '$lib/planner/schools/types';
import { LONG_RUN_KEY } from '$lib/planner/core/placement';
import { NO_KEY_SESSION_DAYS, NO_LONG_RUN_DAYS, raceShapes, type GoalRace } from '$lib/planner/core/goal-race';
import { formatDuration } from '$lib/utils/race';
import { formatVolume } from '$lib/planner/plan-view';
import { labelPaces } from '$lib/planner/core/targets';
import type { Anchor } from '$lib/planner/core/anchor';
import type { WeekOutlook } from '$lib/planner/core/pull';
import { withLanguage } from '$lib/server/i18n/prompt-language';

export interface AiRequestInput {
    system: string;
    user: string;
    maxTokens: number;
    /** Ask the model for a JSON object. */
    json: boolean;
    /**
     * The anchor the prompt was built with. The proxy ignores it; finalize reads it back so costing
     * and pace targets match what the model was told, even if a newer result arrives meanwhile.
     */
    anchor: Anchor | null;
    /** The goal race these days are written around; finalize checks the placement against it. */
    raceDate: string | null;
}

export interface WeekPromptInput {
    school: SchoolDefinition;
    phase: { name: string; intent: string; source: 'SCHOOL' | 'LEAD_IN' };
    week: {
        startDate: string;
        /** First and last day inside the horizon. */
        from: string;
        to: string;
        isCutback: boolean;
        isTaper: boolean;
        volumeTarget: number;
        volumeUnit: VolumeUnit;
        strengthSessionTarget: number;
        timeTrialDistanceM: number | null;
    };
    availability: AvailabilityMap;
    longRunDay: number;
    /** Whether one day may hold both a run and a lift. */
    sameDaySessions: boolean;
    anchor: Anchor | null;
    /** Set at a pull; week 1 has none. */
    outlook?: WeekOutlook;
    /** Tune-up races inside the week: fixed sessions the plan schedules around (story 36). */
    fixtures?: { date: string; name: string | null; distanceM: number | null }[];
    /** The plan's own race (spec #479). Shapes the days that hold it or end just before it. */
    goalRace?: GoalRace | null;
    /** Set on a revision: the rest of the week is rewritten around what already happened (ADR 0015). */
    revision?: RevisionContext;
}

export interface PromptSession {
    date: string;
    title: string;
    load: number;
}

export interface RevisionContext {
    done: PromptSession[];
    unscheduledLoad: number;
    /** Athlete sessions an automatic revision must keep. */
    fixed: PromptSession[];
    /** The sessions being rewritten, on their current days: they keep those days where they can (ADR 0026). */
    rewritten: PromptSession[];
    /** Recovery budget minus executed and fixed load; null when the week is ungated. */
    loadLeft: number | null;
    /** The cause, in words built from the reason's numbers. */
    why: string;
    /** The athlete's check-ins asked for it. */
    unwell: boolean;
}

const OUTLOOK_LINES: Record<Exclude<WeekOutlook, 'NORMAL'>, string> = {
    BUSY: 'Week outlook: busy. Keep sessions short and drop easy volume before key sessions.',
    TRAVEL: 'Week outlook: travel. Prefer runs that need no track or gym; keep strength to bodyweight.',
    ILL: 'Week outlook: ill. Favour easy running and light strength.',
};

/** Reasoning models spend output tokens on thinking; a week needs ~5k (ADR 0016 estimate). */
const MAX_TOKENS = 8000;

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const SYSTEM = `You are a running and strength coach writing one week of a training plan.
Follow the training school you are given exactly. Use only its intensity labels, key sessions and strength templates.
Answer with one JSON object and nothing else, in this shape:
{"sessions":[
 {"kind":"RUNNING","date":"YYYY-MM-DD","title":"...","keySession":"<key or null>","cutKey":"<cut-order key or null>",
  "steps":[{"label":"<label key>","durationSec":600,"note":"..."},{"repeat":5,"steps":[{"label":"<label key>","distanceM":1000},{"label":"<label key>","durationSec":120}]}]},
 {"kind":"STRENGTH","date":"YYYY-MM-DD","title":"...","template":"<template key>","durationMin":45,
  "exercises":[{"name":"Back squat","sets":4,"reps":"6","load":"RPE 7"}]}
]}
Rules that reject the whole week when broken:
- Every running step has a label from the list and either durationSec or distanceM.
- Repeats are one level deep.
- Only RUNNING and STRENGTH sessions.
- Sessions only on the training days listed, inside the dates given.
- The long run (keySession "${LONG_RUN_KEY}") falls on the long-run day.
- No two key sessions on consecutive days.
- No heavy strength template on the day before a key run.
- No strength session on the long-run day.
- In a full week, at least one day has no session.`;

function list(lines: string[]): string {
    return lines.map((l) => `- ${l}`).join('\n');
}

const sessionLine = (s: PromptSession) => `${s.date}: ${s.title} (load ${s.load})`;

function revisionSections(r: RevisionContext, from: string): string[] {
    return [
        `Revision: rewrite only the remaining days of this week, from ${from}. The week's targets are totals; what is already done counts toward them. Why: ${r.why}`,
        r.done.length ? `Already done this week:\n${list(r.done.map(sessionLine))}` : '',
        r.unscheduledLoad > 0 ? `Unscheduled training this week: load ${r.unscheduledLoad}.` : '',
        r.fixed.length
            ? `Sessions the athlete wrote (they stay; write nothing on their days):\n${list(r.fixed.map(sessionLine))}`
            : '',
        r.rewritten.length
            ? `Sessions you are rewriting, on their current days. Keep each one on its day unless a rule above forbids it:\n${list(r.rewritten.map(sessionLine))}`
            : '',
        r.loadLeft != null ? `Load left in the recovery budget: ${r.loadLeft}. Stay within it.` : '',
        r.unwell ? 'The athlete reported feeling unwell: favour easy running and light strength.' : '',
    ];
}

/** The days a week may hold a session: training days inside the horizon, without race day. */
export function trainableDays(
    week: { startDate: string; from: string; to: string },
    availability: AvailabilityMap,
    raceDate: string | null,
): string[] {
    const days: string[] = [];
    for (let date = week.from; date <= week.to; date = addDays(date, 1)) {
        if (date !== raceDate && availability[WEEKDAYS[daysBetween(week.startDate, date)]]) days.push(date);
    }
    return days;
}

function raceSection(race: GoalRace): string {
    const facts = [
        race.name ?? 'race',
        race.distanceM ? `${race.distanceM / 1000} km` : '',
        race.targetTimeSec ? `target ${formatDuration(race.targetTimeSec)}` : '',
    ].filter(Boolean);
    return [
        `Goal race, which the whole plan builds to: ${race.date}, ${facts.join(', ')}.`,
        'Write no session on race day; the running volume target does not include the race.',
        `Write no long run in the ${NO_LONG_RUN_DAYS} days before it, no key session in the ${NO_KEY_SESSION_DAYS} days before it and no strength session on the day before it.`,
    ].join(' ');
}

export function buildWeekPrompt(input: WeekPromptInput): AiRequestInput {
    const { school, phase, week } = input;
    const race = raceShapes(input.goalRace, week.from, week.to) ? input.goalRace : null;
    const isLongRunDay = (date: string) => daysBetween(week.startDate, date) === input.longRunDay;
    const dates = trainableDays(week, input.availability, race?.date ?? null);
    const liftDays = dates.filter((d) => !isLongRunDay(d) && !(race && d === addDays(race.date, -1))).length;
    const days = dates.map((date) => {
        const longRun = isLongRunDay(date) && !(race && date >= addDays(race.date, -NO_LONG_RUN_DAYS));
        return `${date} (${DAY_NAMES[daysBetween(week.startDate, date)]})${longRun ? ' — long-run day' : ''}`;
    });
    // A partial week can have too few days for its target; asking for more makes a rule-breaking week.
    const strengthSessions = Math.min(week.strengthSessionTarget, liftDays);

    const weekKind = [week.isCutback && 'cutback week', week.isTaper && 'taper week'].filter(Boolean).join(', ');
    const sections = [
        `Training school: ${school.name}. ${school.tagline}`,
        `Phase: ${phase.name}${phase.source === 'LEAD_IN' ? ` (GymCraft lead-in, shaped to fit ${school.name}: ${school.leadIn.split.value}; neuromuscular touch: ${school.leadIn.touch.value})` : ''}. Intent: ${phase.intent}`,
        `Week: ${week.from} to ${week.to}${weekKind ? ` (${weekKind})` : ''}.`,
        `Running volume target: ${formatVolume(week.volumeTarget, week.volumeUnit)}.`,
        `Strength sessions: exactly ${strengthSessions}.`,
        input.sameDaySessions
            ? ''
            : 'Never put a run and a strength session on the same day. If the days run out, write fewer strength sessions.',
        input.outlook && input.outlook !== 'NORMAL' ? OUTLOOK_LINES[input.outlook] : '',
        race ? raceSection(race) : '',
        week.timeTrialDistanceM
            ? `Schedule a ${week.timeTrialDistanceM / 1000} km time trial as one running session, all-out after a warm-up.`
            : '',
        input.fixtures?.length
            ? `Tune-up races, fixed by the athlete (write no session on these days; treat each as a key session):\n${list(
                  input.fixtures.map(
                      (f) => `${f.date}: ${f.name ?? 'race'}${f.distanceM ? ` (${f.distanceM / 1000} km)` : ''}`,
                  ),
              )}`
            : '',
        ...(input.revision ? revisionSections(input.revision, week.from) : []),
        `Training days:\n${list(days)}`,
        `Intensity labels (use the key):\n${list(school.intensityLabels.map((l) => `${l.key}: ${l.name}`))}`,
        `Key sessions (keySession):\n${list(school.keySessions.map((k) => `${k.key}: ${k.name}`))}`,
        `Other runs (cutKey), cheapest to lose first: ${school.cutOrder.value.join(', ')}.`,
        `Strength templates:\n${list(school.strengthTemplates.map((t) => `${t.key}: ${t.name} (${t.tag})`))}`,
        distanceRule(labelPaces(school, input.anchor)),
    ];

    return {
        system: withLanguage(SYSTEM),
        user: sections.filter(Boolean).join('\n\n'),
        maxTokens: MAX_TOKENS,
        json: true,
        anchor: input.anchor,
        raceDate: race?.date ?? null,
    };
}

/**
 * Finalize costs a distance step from its label's pace, so only labels with a pace may use
 * distanceM. A heart-rate label (Pfitzinger's GA, Seiler's zones) has none, even with an anchor.
 */
function distanceRule(paces: Record<string, number> | null): string {
    if (!paces) return 'No pace anchor exists: every running step must use durationSec, never distanceM.';
    return `distanceM is allowed only on labels: ${Object.keys(paces).join(', ')}; every other label must use durationSec.`;
}
