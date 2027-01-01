<script lang="ts">
    // Shown only where the app can still be installed: nothing in an installed app or an unsupported browser.
    import { onMount } from 'svelte';
    import { DownloadIcon } from 'svelte-feather-icons';
    import { m } from '$lib/paraglide/messages.js';
    import { installPrompt, isInstalled, isIos } from '$lib/pwa/install';

    let installed = true;
    let ios = false;

    onMount(() => {
        installed = isInstalled();
        ios = isIos();
    });

    async function install() {
        const prompt = $installPrompt;
        if (!prompt) return;
        await prompt.prompt();
        // A prompt works only once; the browser sends a new event if it can ask again.
        installPrompt.set(null);
    }
</script>

{#if !installed && ($installPrompt || ios)}
    <section class="rounded-container-token border border-surface-500/40 p-5" aria-labelledby="install-heading">
        <h3 id="install-heading" class="h3 mb-2">{m.install_heading()}</h3>
        <p class="mb-4 text-sm opacity-75">{m.install_description()}</p>
        {#if $installPrompt}
            <button type="button" class="btn variant-filled-primary" on:click={install}>
                <DownloadIcon size="18" />
                <span>{m.install_button()}</span>
            </button>
        {:else}
            <ol class="list-decimal pl-5 space-y-1">
                <li>{m.install_ios_share()}</li>
                <li>{m.install_ios_add()}</li>
            </ol>
        {/if}
    </section>
{/if}
