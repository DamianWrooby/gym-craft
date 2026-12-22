// Sessions the athlete added or edited that the server has not confirmed yet (#451). They live
// outside the components, because a session moved to another day gets a new card, and a week change
// removes the form: a failed save must still bring back what the athlete typed.
import omit from 'lodash/omit';
import { get, writable, type Readable } from 'svelte/store';
import { m } from '$lib/paraglide/messages.js';
import { otherModalityLabel } from '$lib/i18n/labels';
import { addSession, editSession } from './session-client';
import { refreshPlan } from './refresh-plan';
import { BODY_VERSION, type OtherBody, type RunningBody, type SessionKind, type StrengthBody } from './core/session';
import type { SchoolDefinition } from './schools/types';
import type { PlanViewSession, PlanViewWeek } from './plan-view';

/** What the session form sends. */
export type SessionPayload = { kind: SessionKind; date: string; title: string } & Record<string, unknown>;

export interface SessionDraft {
    key: string;
    weekId: string;
    /** The session being edited; null for a new one. */
    sessionId: string | null;
    payload: SessionPayload;
    /** The session as the plan shows it while the request runs. */
    expected: PlanViewSession;
    state: 'SAVING' | 'FAILED';
    error: string | null;
}

const drafts = writable<SessionDraft[]>([]);
export const sessionDrafts: Readable<SessionDraft[]> = { subscribe: drafts.subscribe };

let nextKey = 0;

export const discardDraft = (key: string) => drafts.update((all) => all.filter((d) => d.key !== key));

/** Shows the session at once, then saves it. A failure keeps the draft, so the form can reopen with it. */
export async function submitDraft(input: {
    userId: string;
    weekId: string;
    /** The session being edited, or null when adding. */
    session: PlanViewSession | null;
    payload: SessionPayload;
    school: SchoolDefinition | null;
    /** The failed draft this one replaces. */
    retryOf?: string;
}): Promise<void> {
    const { userId, session, payload } = input;
    // One save at a time per session: a second submit would edit a row the first one replaces.
    if (session && get(drafts).some((d) => d.sessionId === session.id && d.state === 'SAVING')) return;

    const key = `draft-${nextKey++}`;
    const draft: SessionDraft = {
        key,
        weekId: input.weekId,
        sessionId: session?.id ?? null,
        payload,
        expected: expectedSession(key, session, payload, input.school),
        state: 'SAVING',
        error: null,
    };
    drafts.update((all) => [...all.filter((d) => d.key !== input.retryOf), draft]);

    const result = session ? await editSession(userId, session.id, payload) : await addSession(userId, payload);
    if ('error' in result) {
        drafts.update((all) => all.map((d) => (d.key === key ? { ...d, state: 'FAILED', error: result.error } : d)));
        return;
    }
    try {
        await refreshPlan();
    } finally {
        discardDraft(key);
    }
}

function expectedSession(
    key: string,
    session: PlanViewSession | null,
    payload: SessionPayload,
    school: SchoolDefinition | null,
): PlanViewSession {
    const shown = session ?? {
        id: key,
        sequence: 0,
        status: 'PLANNED' as const,
        // The server costs the session, so the budget bar never reads a draft.
        plannedLoad: 0,
        loadMethod: 'DURATION' as const,
        staleAnchor: false,
        activityId: null,
    };
    return {
        ...shown,
        kind: payload.kind,
        scheduledDate: payload.date,
        notConfirmed: false,
        body: expectedBody(session, payload, school),
    };
}

function expectedBody(
    session: PlanViewSession | null,
    payload: SessionPayload,
    school: SchoolDefinition | null,
): PlanViewSession['body'] {
    const { kind, title } = payload;
    const base = { bodyVersion: BODY_VERSION, ...session?.body, ...omit(payload, ['kind', 'date', 'title']) };
    if (kind === 'OTHER') {
        const body = base as Omit<OtherBody, 'title'>;
        return { ...body, title: title.trim() || otherModalityLabel(body.modality ?? 'other') };
    }
    if (kind === 'STRENGTH') {
        const body = base as Omit<StrengthBody, 'title' | 'heavy'>;
        const heavy = school?.strengthTemplates.find((t) => t.key === body.template)?.tag === 'heavy';
        return { ...body, heavy, title: title.trim() || m.form_kind_strength() };
    }
    return {
        reason: null,
        ...(base as Omit<RunningBody, 'title' | 'reason'>),
        title: title.trim() || m.form_kind_run(),
    };
}

/** The week with every save in flight applied. Failed drafts are left out: the plan shows what is stored. */
export function withDrafts<W extends Pick<PlanViewWeek, 'id' | 'sessions'>>(week: W, all: SessionDraft[]): W {
    const saving = all.filter((d) => d.weekId === week.id && d.state === 'SAVING');
    if (saving.length === 0) return week;
    let sessions = week.sessions;
    for (const { sessionId, expected } of saving) {
        if (sessionId == null) {
            sessions = [...sessions, expected];
            continue;
        }
        const current = sessions.find((s) => s.id === sessionId);
        // Gone once the reload brought its successor.
        if (!current) continue;
        sessions =
            current.scheduledDate === expected.scheduledDate
                ? sessions.map((s) => (s.id === sessionId ? expected : s))
                : // A session moved to another day comes last there, as on the server.
                  [...sessions.filter((s) => s.id !== sessionId), expected];
    }
    return { ...week, sessions };
}
