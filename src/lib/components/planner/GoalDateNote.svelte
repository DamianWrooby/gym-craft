<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    // The race goal was moved on the profile, but the plan still ends on the old date (spec #479).
    import { createEventDispatcher } from 'svelte';

    export let goalDate: string;
    export let planDate: string;

    const dispatch = createEventDispatcher<{ recut: void }>();
</script>

<section class="gc-panel p-4 space-y-2" role="status">
    <p class="text-sm text-amber-200">{m.goal_date_moved({ goalDate, planDate })}</p>
    <button type="button" class="gc-ghost" on:click={() => dispatch('recut')}>{m.recut_move_date()}</button>
</section>
