// Answers to a week's ask (ADR 0013) that the server has not confirmed yet (#451). Kept outside the
// components, because the athlete may look at another week while one is being saved.
import omit from 'lodash/omit';
import { get, writable, type Readable } from 'svelte/store';
import type { DecisionOption, SessionRef } from './core/conflict';
import { answerDecision } from './generation-client';
import type { PlanViewWeek } from './plan-view';
import { refreshPlan } from './refresh-plan';

export type WeekAnswer = { state: 'SAVING'; choice: DecisionOption } | { state: 'FAILED'; error: string };

const answers = writable<Record<string, WeekAnswer>>({});
export const weekAnswers: Readable<Record<string, WeekAnswer>> = { subscribe: answers.subscribe };

const put = (weekId: string, answer: WeekAnswer) => answers.update((all) => ({ ...all, [weekId]: answer }));

/** Shows the answer at once, then saves it. A failure brings the question back with the error. */
export async function submitAnswer(userId: string, weekId: string, choice: DecisionOption): Promise<void> {
    if (get(answers)[weekId]?.state === 'SAVING') return;
    put(weekId, { state: 'SAVING', choice });
    const result = await answerDecision(userId, weekId, choice);
    if ('error' in result) return put(weekId, { state: 'FAILED', error: result.error });
    try {
        await refreshPlan();
    } finally {
        answers.update((all) => omit(all, weekId));
    }
}

const DECIDED = { DROP: 'DROPPED', DOWNGRADE: 'DOWNGRADED', KEEP: 'KEPT' } as const;

/**
 * The week as the server will store the answer. A downgraded session keeps its old steps until the
 * reload: only the server sets its new targets and load.
 */
export function withAnswer<W extends Pick<PlanViewWeek, 'decision' | 'conflict' | 'sessions'>>(
    week: W,
    answer: WeekAnswer | undefined,
): W {
    if (answer?.state !== 'SAVING' || week.decision !== 'PENDING') return week;
    const { choice } = answer;
    if (choice === 'REWRITE') {
        // The planned sessions go and the week is written again.
        return {
            ...week,
            decision: null,
            conflict: null,
            sessions: week.sessions.filter((s) => s.status !== 'PLANNED'),
        };
    }
    const decided = { ...week, decision: DECIDED[choice] };
    const ask = week.conflict?.budget;
    // A placement ask has already left its session out.
    if (choice === 'KEEP' || week.conflict?.placement?.asked || ask?.kind !== 'ASK') return decided;
    const gone: SessionRef[] = choice === 'DROP' ? [...ask.removed, ask.keySession] : ask.removed;
    const isGone = (s: PlanViewWeek['sessions'][number]) =>
        s.status === 'PLANNED' && gone.some((r) => r.scheduledDate === s.scheduledDate && r.sequence === s.sequence);
    return { ...decided, sessions: week.sessions.filter((s) => !isGone(s)) };
}
