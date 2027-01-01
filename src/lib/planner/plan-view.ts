// The shape the /app/plan page renders. Built on the server from the stored plan; pure.
import { tuneUpFixtures, type FixtureGoal, type TuneUpFixture } from './core/fixtures';
import type { GoalRace } from './core/goal-race';
import { getSchool, isSchoolId } from './schools/catalogue';
import { displayPhase, displaySchool } from '$lib/i18n/school-text';
import type { SchoolId, VolumeUnit } from './schools/types';
import type { PlanRationale } from './core/explain';
import type { CheckIn } from './core/check-in';
import { pullTarget, suggestOutlook, unconfirmedSessions, type OutlookSuggestion } from './core/pull';
import type { OtherBody, PlannedLoadMethod, RunningBody, SessionKind, StrengthBody } from './core/session';
import { evaluateWeek, type WeekEvaluation } from './core/budget';
import { schoolStillOver, type ConflictRecord } from './core/conflict';

export interface PlanViewSession {
    id: string;
    kind: SessionKind;
    scheduledDate: string;
    sequence: number;
    status: 'PLANNED' | 'DONE' | 'SKIPPED' | 'SUPERSEDED';
    plannedLoad: number;
    loadMethod: PlannedLoadMethod;
    /** The pace targets rest on an anchor that aged out of its window. */
    staleAnchor: boolean;
    /** The synced activity this session is linked to, or null. */
    activityId: string | null;
    /** Past, unlinked, and neither marked done nor skipped (CONTEXT.md "Not confirmed"). */
    notConfirmed: boolean;
    /** Added by the athlete, not an edit of a session the plan wrote. Only these can be deleted. */
    addedByAthlete: boolean;
    body: RunningBody | StrengthBody | OtherBody;
}

/** A synced activity in the current week, offered for linking by hand (story 64). */
export interface PlanViewActivity {
    id: string;
    name: string;
    kind: SessionKind;
    date: string;
    durationSec: number;
    /** The session it is linked to; null for an unscheduled activity. */
    linkedSessionId: string | null;
}

/** The AI request writing a week, as far as the page needs it. */
export interface PlanViewRequest {
    id: string;
    status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';
    retriesLeft: number;
}

export interface PlanViewPhase {
    ordinal: number;
    name: string;
    intent: string;
    source: 'SCHOOL' | 'LEAD_IN';
    startDate: string;
    endDate: string;
    weekIndexes: number[];
}

export interface PlanViewWeek {
    id: string;
    index: number;
    phaseOrdinal: number;
    startDate: string;
    endDate: string;
    inHorizonDays: number;
    generation: 'PENDING' | 'GENERATED' | 'FAILED';
    isCutback: boolean;
    isTaper: boolean;
    /** The time trial scheduled in this week, when no anchor existed at layout. */
    timeTrialDistanceM: number | null;
    volumeTarget: number;
    volumeUnit: VolumeUnit;
    strengthSessionTarget: number;
    sessions: PlanViewSession[];
    request: PlanViewRequest | null;
    budget: PlanViewBudget;
    /** What finalize cut or asked; null when the week stands as written. */
    conflict: ConflictRecord | null;
    /** The athlete's answer to an ask; KEPT is the per-week override. */
    decision: 'PENDING' | 'DROPPED' | 'DOWNGRADED' | 'KEPT' | null;
}

/** The recovery budget as frozen on the week at the pull (ADR 0011). */
export interface PlanViewBudget {
    struck: boolean;
    recoveryBudget: number | null;
    chronicLoad: number | null;
    chronicFallbackShare: number | null;
    absence: 'NO_TRACKED_ACTIVITY' | 'SHORT_HISTORY' | null;
}

export interface PlanView {
    id: string;
    school: { id: SchoolId | null; name: string; lore: string; tagline: string };
    goalName: string;
    startDate: string;
    endDate: string;
    phases: PlanViewPhase[];
    weeks: PlanViewWeek[];
    fixtures: TuneUpFixture[];
    /** The plan's own race, on its last day; null when the goal is not a dated race. */
    goalRace: GoalRace | null;
    /** The race goal's date when the athlete changed it and the plan did not follow; null when they agree. */
    movedGoalDate: string | null;
    /** Index of the week holding today; null before the start or after the end. */
    currentWeekIndex: number | null;
    /** Null for plans created before the rationale was stored. */
    rationale: PlanRationale | null;
    /** The week a pull would write today, with past sessions still to confirm; null when none. */
    pull: { weekIndex: number; unconfirmed: PlanViewSession[]; suggestion: OutlookSuggestion | null } | null;
    /** Weeks the athlete kept over budget: the school-fit evidence (ADR 0013). */
    keptWeeks: number;
    /** Weeks still over budget after a drop or downgrade: the same evidence, counted apart (#425). */
    stillOverWeeks: number;
}

export interface StoredPlan {
    id: string;
    startDate: string;
    endDate: string;
    goalId: string;
    goalName: string;
    goalRace: GoalRace | null;
    /** The bound goal's own date, which the athlete can edit on the profile. */
    goalDate: string | null;
    rationale: PlanRationale | null;
    phases: {
        ordinal: number;
        name: string;
        intent: string;
        source: 'SCHOOL' | 'LEAD_IN';
        school: string;
        startDate: string;
        endDate: string;
        weeks: Omit<PlanViewWeek, 'index' | 'phaseOrdinal'>[];
    }[];
}

export function toPlanView(plan: StoredPlan, goals: FixtureGoal[], today: string, checkIns: CheckIn[] = []): PlanView {
    const weeks: PlanViewWeek[] = [];
    const phases: PlanViewPhase[] = plan.phases.map((p) => {
        const weekIndexes = p.weeks.map((w) => {
            weeks.push({ ...w, index: weeks.length, phaseOrdinal: p.ordinal });
            return weeks.length - 1;
        });
        return {
            ordinal: p.ordinal,
            ...displayPhase(p.school, p.name, p.intent),
            source: p.source,
            startDate: p.startDate,
            endDate: p.endDate,
            weekIndexes,
        };
    });

    // The school shown in the header is the one the plan's latest school phase runs under.
    const schoolId = [...plan.phases].reverse().find((p) => p.source === 'SCHOOL')?.school;
    const school = isSchoolId(schoolId) ? displaySchool(getSchool(schoolId)) : null;

    const current = weeks.find((w) => today >= w.startDate && today <= w.endDate);
    const pullWeek = pullTarget(
        weeks.map((w) => ({ ...w, hasRequest: w.request != null || w.generation === 'GENERATED' })),
        today,
    );
    return {
        id: plan.id,
        school: school
            ? { id: school.id, name: school.name, lore: school.lore, tagline: school.tagline }
            : { id: null, name: schoolId ?? 'Unknown school', lore: '', tagline: '' },
        goalName: plan.goalName,
        startDate: plan.startDate,
        endDate: plan.endDate,
        phases,
        weeks,
        fixtures: tuneUpFixtures({
            goals,
            boundGoalId: plan.goalId,
            startDate: plan.startDate,
            endDate: plan.endDate,
            weeks,
        }),
        goalRace: plan.goalRace,
        movedGoalDate: plan.goalRace && plan.goalDate !== plan.endDate && today < plan.endDate ? plan.goalDate : null,
        currentWeekIndex: current && today >= plan.startDate && today <= plan.endDate ? current.index : null,
        rationale: plan.rationale,
        keptWeeks: weeks.filter((w) => w.decision === 'KEPT').length,
        stillOverWeeks: weeks.filter(schoolStillOver).length,
        pull: pullWeek
            ? {
                  weekIndex: pullWeek.index,
                  // Last week's and this week's: older ones stay "not confirmed" without blocking.
                  unconfirmed: unconfirmedSessions(
                      weeks.filter((w) => current && w.index >= current.index - 1).flatMap((w) => w.sessions),
                      today,
                  ),
                  suggestion: suggestOutlook(checkIns, today),
              }
            : null,
    };
}

export function formatVolume(value: number, unit: VolumeUnit): string {
    if (unit === 'METRES') return `${Math.round(value / 100) / 10} km`;
    const h = Math.floor(value / 60);
    const m = value % 60;
    return h > 0 ? `${h} h ${m.toString().padStart(2, '0')} min` : `${m} min`;
}

export type BudgetBarState =
    | { kind: 'unstruck' }
    | { kind: 'needs-tracked-activity' }
    | { kind: 'needs-tracked-training' }
    | {
          kind: 'within' | 'over';
          evaluation: WeekEvaluation;
          budget: number;
          chronicLoad: number | null;
          chronicFallbackShare: number | null;
          /** The athlete chose to keep this week over budget. */
          kept: boolean;
      };

/** One bar for running and strength together; never split by kind. */
export function budgetBarState(week: Pick<PlanViewWeek, 'budget' | 'sessions' | 'decision'>): BudgetBarState {
    const { budget } = week;
    if (!budget.struck) return { kind: 'unstruck' };
    if (budget.recoveryBudget == null) {
        return budget.absence === 'NO_TRACKED_ACTIVITY'
            ? { kind: 'needs-tracked-activity' }
            : { kind: 'needs-tracked-training' };
    }
    // A skipped session spends nothing; a manual done keeps its planned load (story 65).
    const evaluation = evaluateWeek(
        week.sessions
            .filter((s) => s.status !== 'SKIPPED')
            .map((s) => ({ plannedLoad: s.plannedLoad, method: s.loadMethod })),
        budget.recoveryBudget,
    );
    return {
        kind: evaluation.verdict === 'over' ? 'over' : 'within',
        evaluation,
        budget: budget.recoveryBudget,
        chronicLoad: budget.chronicLoad,
        chronicFallbackShare: budget.chronicFallbackShare,
        kept: week.decision === 'KEPT',
    };
}

export function sessionsDone(week: Pick<PlanViewWeek, 'sessions'>): { done: number; total: number } {
    return { done: week.sessions.filter((s) => s.status === 'DONE').length, total: week.sessions.length };
}
