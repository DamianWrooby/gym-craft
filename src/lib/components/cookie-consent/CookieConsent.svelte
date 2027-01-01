<script lang="ts">
    import { onMount } from 'svelte';
    import { fade } from 'svelte/transition';
    import { m } from '$lib/paraglide/messages.js';
    import { cookieBannerOpened } from '@/stores';
    import {
        applyAnalyticsConsent,
        readAnalyticsConsent,
        saveAnalyticsConsent,
        type AnalyticsConsent,
    } from '$lib/analytics/consent';

    onMount(() => {
        const consent = readAnalyticsConsent();
        applyAnalyticsConsent(consent);
        cookieBannerOpened.set(consent === null);
    });

    function answer(consent: AnalyticsConsent) {
        saveAnalyticsConsent(consent);
        cookieBannerOpened.set(false);
    }
</script>

{#if $cookieBannerOpened}
    <aside
        aria-labelledby="cookie-consent-title"
        class="cookie-consent alert variant-filled-tertiary dark:variant-filled-surface fixed flex-col z-10 w-full bottom-20 md:w-1/4 md:right-2.5"
        transition:fade|local={{ duration: 50 }}>
        <div class="alert-message">
            <h3 id="cookie-consent-title" class="h3">{m.cookie_banner_title()}</h3>
            <p>{m.cookie_banner_message()}</p>
        </div>
        <!-- Same style on both: declining must be as easy as accepting. -->
        <div class="alert-actions flex flex-wrap justify-end gap-2 w-full">
            <button on:click={() => answer('denied')} type="button" class="btn variant-filled-primary"
                >{m.cookie_banner_decline()}</button>
            <button on:click={() => answer('granted')} type="button" class="btn variant-filled-primary"
                >{m.cookie_banner_accept()}</button>
        </div>
    </aside>
{/if}
