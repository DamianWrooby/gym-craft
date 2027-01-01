<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import { Avatar, getModalStore, type ModalSettings } from '@skeletonlabs/skeleton';
    import { page } from '$app/stores';
    import type { User } from '@/models/user/user.model';
    import { BarChart2Icon, CalendarIcon, LogOutIcon } from 'svelte-feather-icons';

    export let user: User;

    $: firstLetter = user?.name[0].toUpperCase();
    $: isActive = (path: string) => $page.url.pathname.startsWith(path);

    const modalStore = getModalStore();
    let logoutForm: HTMLFormElement;

    function confirmLogout() {
        const modal: ModalSettings = {
            type: 'confirm',
            title: m.nav_logout(),
            body: m.nav_logout_confirm(),
            buttonTextConfirm: m.nav_logout(),
            response: (confirmed: boolean) => {
                // form.submit() skips the submit event, so this does not re-open the modal.
                if (confirmed) logoutForm.submit();
            },
        };
        modalStore.trigger(modal);
    }
</script>

<nav class="flex items-center text-surface-500 font-semibold whitespace-nowrap">
    {#if !user}
        <a
            class="px-4 py-2.5 md:py-0 hover:text-tertiary-500"
            class:text-tertiary-500={isActive('/app/login')}
            href="/app/login">{m.nav_login()}</a>
        <a
            class="px-4 py-2.5 md:py-0 hover:text-tertiary-500"
            class:text-tertiary-500={isActive('/app/register')}
            href="/app/register">{m.nav_register()}</a>
    {:else}
        <!-- Below md these links are in BottomNav. -->
        <a
            class="hidden md:block px-4 hover:text-tertiary-500"
            class:!border-tertiary-500={isActive('/app/my-account')}
            href="/app/my-account"
            data-sveltekit-reload>
            <Avatar
                initials={firstLetter}
                background="bg-tertiary-900"
                border="border-2 border-surface-300-600-token hover:!border-tertiary-500"
                width="w-8" />
        </a>
        <a
            class="hidden md:flex px-4 hover:text-tertiary-500 items-center gap-1.5"
            class:text-tertiary-500={isActive('/app/plan')}
            href="/app/plan">
            <CalendarIcon size="18" />
            <span>{m.nav_plan()}</span>
        </a>
        <a
            class="hidden md:flex px-4 hover:text-tertiary-500 items-center gap-1.5"
            class:text-tertiary-500={isActive('/app/analytics')}
            href="/app/analytics">
            <BarChart2Icon size="18" />
            <span>{m.nav_analytics()}</span>
        </a>
        <span class="hidden md:block text-surface-300 select-none">|</span>
        <form action="/app/logout" method="POST" bind:this={logoutForm} on:submit|preventDefault={confirmLogout}>
            <!-- Icon-only on phones, where the full label pushes the bar past the screen edge. -->
            <button
                class="px-3 py-2.5 sm:px-4 md:py-0 hover:text-tertiary-500 flex items-center"
                type="submit"
                title={m.nav_logout()}
                aria-label={m.nav_logout()}>
                <LogOutIcon size="18" class="sm:hidden" />
                <span class="hidden sm:inline">{m.nav_logout()}</span>
            </button>
        </form>
    {/if}
</nav>
