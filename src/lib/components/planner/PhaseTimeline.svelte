<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import { createEventDispatcher } from 'svelte';
    import type { PlanView } from '$lib/planner/plan-view';

    export let plan: PlanView;
    export let selected: number | null = null;

    const dispatch = createEventDispatcher<{ select: number }>();

    // Lead-in in grey (GymCraft's phase); school phases alternate crimson and blue.
    const phaseColor = (source: string, ordinal: number) =>
        source === 'LEAD_IN' ? 'bg-slate-500' : ordinal % 2 === 0 ? 'bg-rose-600' : 'bg-sky-600';

    $: fixtureWeeks = new Map(plan.fixtures.map((f) => [f.weekIndex, f]));

    const holdsRace = (week: PlanView['weeks'][number], race: PlanView['goalRace']) =>
        race != null && race.date >= week.startDate && race.date <= week.endDate;

    function weekAria(index: number): string {
        const week = plan.weeks[index];
        const fixture = fixtureWeeks.get(index);
        const parts = [m.timeline_week({ n: index + 1 })];
        if (week.isCutback) parts.push(m.timeline_cutback());
        if (week.isTaper) parts.push(m.timeline_taper());
        if (week.timeTrialDistanceM) parts.push(m.timeline_time_trial());
        parts.push(
            week.generation === 'PENDING'
                ? m.timeline_not_written()
                : week.generation === 'FAILED'
                  ? m.timeline_failed()
                  : m.timeline_written(),
        );
        if (fixture) parts.push(m.timeline_tune_up({ name: fixture.name ?? m.timeline_race() }));
        if (holdsRace(week, plan.goalRace)) parts.push(m.calendar_goal_race());
        return parts.join(', ');
    }
</script>

<section class="gc-panel p-4 space-y-3" aria-label={m.timeline_aria()}>
    <div class="flex justify-between text-[11px] uppercase tracking-[0.2em] text-slate-400">
        <span>{plan.startDate}</span>
        <span>{m.timeline_horizon({ weeks: plan.weeks.length })}</span>
        <span>{plan.endDate}</span>
    </div>

    <div class="flex gap-1 overflow-x-auto pb-6">
        {#each plan.phases as phase}
            <div style="flex: {phase.weekIndexes.length} 0 0" class="min-w-[2.5rem]">
                <div class="text-[11px] font-bold truncate mb-1 text-slate-200" title={phase.intent}>
                    {phase.name}
                </div>
                <div class="flex gap-0.5 items-end h-8">
                    {#each phase.weekIndexes as index}
                        {@const week = plan.weeks[index]}
                        {@const fixture = fixtureWeeks.get(index)}
                        <button
                            type="button"
                            data-testid="week-{index}"
                            data-generation={week.generation}
                            on:click={() => dispatch('select', index)}
                            class="relative flex-1 min-w-[0.6rem] rounded-sm transition hover:-translate-y-0.5
                                {week.isCutback ? 'h-5' : week.isTaper ? 'h-6' : 'h-8'}
                                {week.generation === 'FAILED'
                                ? 'bg-red-500 animate-pulse'
                                : phaseColor(phase.source, phase.ordinal)}
                                {week.generation === 'PENDING' ? 'opacity-35 border border-dashed border-white/40' : ''}
                                {selected === index ? 'ring-2 ring-sky-300' : ''}"
                            aria-label={weekAria(index)}>
                            {#if week.timeTrialDistanceM}
                                <span class="absolute -top-3 left-1/2 -translate-x-1/2 text-[10px]" aria-hidden="true"
                                    >⏱</span>
                            {/if}
                            {#if fixture || holdsRace(week, plan.goalRace)}
                                <span class="absolute -top-3 left-1/2 -translate-x-1/2 text-[10px]" aria-hidden="true"
                                    >⚑</span>
                            {/if}
                            {#if index === plan.currentWeekIndex}
                                <span
                                    class="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-sky-300 whitespace-nowrap"
                                    >▲ {m.timeline_now()}</span>
                            {/if}
                        </button>
                    {/each}
                </div>
            </div>
        {/each}
    </div>

    <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
        <span><span class="inline-block w-2 h-2 bg-rose-600 mr-1" />{m.timeline_written()}</span>
        <span><span class="inline-block w-2 h-2 bg-rose-600 opacity-35 mr-1" />{m.timeline_not_written()}</span>
        <span><span class="inline-block w-2 h-2 bg-red-500 mr-1" />{m.timeline_failed()}</span>
        <span>▁ {m.timeline_cutback()}</span>
        <span>▂ {m.timeline_taper()}</span>
        <span>⏱ {m.timeline_time_trial()}</span>
        <span>⚑ {plan.goalRace ? m.timeline_race() : m.timeline_tune_up_legend()}</span>
    </div>
</section>
