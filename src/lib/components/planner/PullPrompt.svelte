<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import InfoTooltip from '$lib/components/info-tooltip/InfoTooltip.svelte';
    import { refreshPlan } from '$lib/planner/refresh-plan';
    import { generateWeek, pullWeek } from '$lib/planner/generation-client';
    import { WEEK_OUTLOOKS, type WeekOutlook } from '$lib/planner/core/pull';
    import type { PlanView } from '$lib/planner/plan-view';

    export let plan: PlanView;
    export let userId: string;
    export let proxySession: string | null;

    const OUTLOOK_NAMES: Record<WeekOutlook, () => string> = {
        NORMAL: m.outlook_normal,
        BUSY: m.outlook_busy,
        TRAVEL: m.outlook_travel,
        ILL: m.outlook_ill,
    };

    const MARKS = ['DONE', 'SKIPPED'] as const;

    $: pull = plan.pull!;
    $: week = plan.weeks[pull.weekIndex];
    /** The athlete's own answer; until then the check-ins may suggest one. */
    let chosen: WeekOutlook | null = null;
    $: suggestion = pull.suggestion;
    $: outlook = chosen ?? suggestion?.outlook ?? 'NORMAL';
    let marks: Record<string, 'DONE' | 'SKIPPED'> = {};
    let busy = false;
    /** The server took the request, so it can't be sent again. */
    let started = false;
    let error: string | null = null;
    $: allMarked = pull.unconfirmed.every((s) => marks[s.id]);

    async function submit() {
        busy = true;
        error = null;
        const confirmations = Object.entries(marks).map(([sessionId, status]) => ({ sessionId, status }));
        const result = await pullWeek(userId, week.id, { outlook, confirmations });
        if ('error' in result) {
            error = result.error;
            busy = false;
            return;
        }
        // No request: the week has no day to train on, so the server already wrote it.
        if (proxySession && result.aiRequestId) {
            const { weekIndex } = pull;
            const input = { userId, weekId: week.id, aiRequestId: result.aiRequestId, session: proxySession };
            const run = await generateWeek(input);
            // Offline a reload would only bring an error page; the week finishes on the next visit.
            if (run.generation === 'PENDING' && run.offline) {
                started = true;
                error = m.pull_offline({ n: weekIndex + 1 });
                busy = false;
                return;
            }
        }
        await refreshPlan();
        busy = false;
    }
</script>

<section class="gc-panel p-4 space-y-4" aria-label={m.pull_write_week({ n: pull.weekIndex + 1 })}>
    <h2 class="flex items-center gap-2 text-lg font-bold text-slate-100">
        {m.pull_next({ n: pull.weekIndex + 1 })}
        <InfoTooltip id="tip-pull" ariaLabel={m.help_aria()} placement="right">{m.help_pull()}</InfoTooltip>
    </h2>

    {#if pull.unconfirmed.length > 0}
        <div class="space-y-2">
            <p class="text-sm text-slate-300">{m.pull_mark_first()}</p>
            <ul class="space-y-2">
                {#each pull.unconfirmed as session (session.id)}
                    <li class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-sm text-slate-200">{session.scheduledDate} · {session.body.title}</span>
                        <span class="flex gap-2">
                            {#each MARKS as status}
                                <button
                                    type="button"
                                    class={marks[session.id] === status ? 'gc-button' : 'gc-ghost'}
                                    aria-pressed={marks[session.id] === status}
                                    disabled={busy || started}
                                    on:click={() => (marks = { ...marks, [session.id]: status })}>
                                    {status === 'DONE' ? m.session_done() : m.session_skipped()}
                                </button>
                            {/each}
                        </span>
                    </li>
                {/each}
            </ul>
        </div>
    {/if}

    <fieldset class="space-y-2">
        <legend class="text-sm text-slate-300">{m.pull_outlook_question({ n: pull.weekIndex + 1 })}</legend>
        <div class="flex flex-wrap gap-2">
            {#each WEEK_OUTLOOKS as option}
                <button
                    type="button"
                    class={outlook === option ? 'gc-button' : 'gc-ghost'}
                    aria-pressed={outlook === option}
                    disabled={busy || started}
                    on:click={() => (chosen = option)}>
                    {OUTLOOK_NAMES[option]()}
                </button>
            {/each}
        </div>
        {#if suggestion && outlook === suggestion.outlook}
            <p class="text-sm text-slate-400">
                {suggestion.outlook === 'ILL'
                    ? m.pull_suggest_ill()
                    : m.pull_suggest_busy({ days: suggestion.poorDays })}
            </p>
        {/if}
    </fieldset>

    <button type="button" class="gc-button" disabled={busy || started || !allMarked} on:click={submit}>
        {busy ? m.pull_writing() : m.pull_write_week({ n: pull.weekIndex + 1 })}
    </button>
    {#if busy}<p class="text-sm text-slate-400">{m.pull_wait()}</p>{/if}
    {#if error}<p class="text-sm text-amber-300" role="alert">{error}</p>{/if}
</section>
