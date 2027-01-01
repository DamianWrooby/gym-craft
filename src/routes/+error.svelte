<script lang="ts">
    // Shown when a layout itself fails, which includes every page opened without a connection.
    import '../app.pcss';
    import { onMount } from 'svelte';
    import { page } from '$app/stores';
    import { m } from '$lib/paraglide/messages.js';

    onMount(() => {
        // The URL is already the page the athlete asked for. A full load lets the service worker answer
        // with the offline page, which tries again when the connection is back.
        if ($page.error?.unreachable) window.location.reload();
    });
</script>

{#if !$page.error?.unreachable}
    <main class="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 class="h1 text-4xl font-bold">{$page.status}</h1>
        <p>{$page.error?.message ?? ''}</p>
        <a class="btn variant-filled-primary" href="/app" data-sveltekit-reload>{m.common_home_page()}</a>
    </main>
{/if}
