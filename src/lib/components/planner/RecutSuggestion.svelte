<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    // Drift suggests a recut; it never regenerates (ADR 0015, story 79). Dismissed, it returns only if
    // drift continues into a new week.
    import { createEventDispatcher } from 'svelte';
    import { refreshPlan } from '$lib/planner/refresh-plan';
    import { dismissRecutSuggestion } from '$lib/planner/adapt-client';

    export let driftWeeks: number;
    export let userId: string;

    /** Hidden from the click on; a failure brings it back. */
    let dismissed = false;
    let error: string | null = null;
    const dispatch = createEventDispatcher<{ recut: void }>();

    async function keepGoing() {
        dismissed = true;
        error = null;
        const result = await dismissRecutSuggestion(userId);
        if ('error' in result) {
            error = result.error;
            dismissed = false;
        } else await refreshPlan();
    }
</script>

{#if !dismissed}
    <section class="gc-panel p-4 space-y-2" role="status" aria-label={m.recut_suggestion_aria()}>
        <p class="text-sm text-amber-200">
            {m.recut_suggestion_drift({ weeks: driftWeeks })}
        </p>
        <p class="text-sm text-slate-300">
            {m.recut_suggestion_options()}
        </p>
        <div class="flex flex-wrap gap-2">
            <button type="button" class="gc-ghost" on:click={() => dispatch('recut')}>
                {m.recut_move_date()}
            </button>
            <button type="button" class="gc-ghost" on:click={() => dispatch('recut')}>
                {m.recut_change_school()}
            </button>
            <button type="button" class="gc-ghost" on:click={keepGoing}>{m.recut_keep_going()}</button>
        </div>
        {#if error}<p class="text-sm text-amber-300">{error}</p>{/if}
    </section>
{/if}
