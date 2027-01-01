<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import SessionCard from './SessionCard.svelte';
    import { distanceName, formatDuration } from '$lib/utils/race';
    import { formatPaceSecPerKm } from '$lib/utils/pace';
    import { targetPaceSecPerKm, type GoalRace } from '$lib/planner/core/goal-race';
    import { addDays } from '$lib/utils/iso-week';
    import { getLocale } from '$lib/paraglide/runtime.js';
    import type { PlanViewActivity, PlanViewWeek } from '$lib/planner/plan-view';
    import type { TuneUpFixture } from '$lib/planner/core/fixtures';
    import type { SchoolDefinition } from '$lib/planner/schools/types';

    export let week: PlanViewWeek;
    export let schoolId: string | null;
    export let fixtures: TuneUpFixture[] = [];
    export let goalRace: GoalRace | null = null;
    export let actions: {
        userId: string;
        school: SchoolDefinition | null;
        activities: PlanViewActivity[] | null;
    } | null = null;

    // The athlete's local date, so "today" matches their own calendar.
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((n, i) => String(n).padStart(i === 0 ? 4 : 2, '0'))
        .join('-');

    // Both session kinds share one day, interleaved: the week reads as one plan.
    $: days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
        const date = addDays(week.startDate, i);
        return {
            name: new Date(`${date}T00:00:00Z`).toLocaleDateString(getLocale(), { weekday: 'short', timeZone: 'UTC' }),
            date,
            sessions: week.sessions.filter((s) => s.scheduledDate === date),
            fixtures: fixtures.filter((f) => f.date === date),
            race: goalRace?.date === date ? goalRace : null,
        };
    });
</script>

<ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" aria-label={m.calendar_aria()}>
    {#each days as day}
        {@const isToday = day.date === today}
        <li class="min-w-0 space-y-1.5" class:gc-today={isToday} aria-current={isToday ? 'date' : undefined}>
            <div class="text-xs uppercase tracking-widest {isToday ? 'text-sky-300' : 'text-slate-500'}">
                {day.name} <span class={isToday ? 'text-sky-400' : 'text-slate-600'}>{day.date.slice(5)}</span>
                {#if isToday}<span class="normal-case tracking-normal">· {m.calendar_today()}</span>{/if}
            </div>
            {#if day.race}
                {@const race = day.race}
                {@const pace = formatPaceSecPerKm(targetPaceSecPerKm(race))}
                <article class="gc-fixture gc-race" aria-label={m.calendar_goal_race()}>
                    <p class="text-[11px] uppercase tracking-widest text-amber-200">⚑ {m.calendar_goal_race()}</p>
                    <p class="font-bold text-amber-300 break-words">
                        {race.name ?? (race.distanceM ? distanceName(race.distanceM) : m.timeline_race())}
                    </p>
                    {#if race.name && race.distanceM}
                        <p class="text-xs text-slate-300">{distanceName(race.distanceM)}</p>
                    {/if}
                    {#if race.targetTimeSec}
                        <p class="text-xs text-slate-300">
                            {m.calendar_race_target({ time: formatDuration(race.targetTimeSec) })}{pace
                                ? ` · ${pace}`
                                : ''}
                        </p>
                    {/if}
                </article>
            {/if}
            <!-- A tune-up race is a fixed session: the athlete's, never moved or rewritten (story 36). -->
            {#each day.fixtures as fixture (fixture.goalId)}
                <article class="gc-fixture" aria-label={m.calendar_tune_up()}>
                    <p class="font-semibold text-amber-300">⚑ {fixture.name ?? m.calendar_tune_up()}</p>
                    <p class="text-xs text-slate-400">
                        {fixture.distanceM ? `${fixture.distanceM / 1000} km · ` : ''}{m.calendar_fixed()}
                    </p>
                </article>
            {/each}
            {#each day.sessions as session (session.id)}
                <SessionCard {session} {schoolId} actions={actions && { ...actions, week }} />
            {:else}
                {#if day.fixtures.length === 0 && !day.race}<p class="text-xs text-slate-600">
                        {m.calendar_rest()}
                    </p>{/if}
            {/each}
        </li>
    {/each}
</ol>

<style>
    .gc-today {
        outline: 1px solid rgba(56, 189, 248, 0.35);
        outline-offset: 4px;
        border-radius: 0.2rem;
    }
    .gc-fixture {
        background: rgba(2, 6, 23, 0.6);
        border: 1px solid rgba(251, 191, 36, 0.4);
        border-left: 2px solid #fbbf24;
        padding: 0.5rem 0.75rem;
    }
    .gc-race {
        background: linear-gradient(135deg, rgba(251, 191, 36, 0.18), rgba(2, 6, 23, 0.6) 70%);
        border-color: #fbbf24;
    }
</style>
