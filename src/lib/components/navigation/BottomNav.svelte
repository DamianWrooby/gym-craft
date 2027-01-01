<script lang="ts">
    // The signed-in athlete's main navigation on phones, in thumb reach. From md up, the top bar has these links.
    import { page } from '$app/stores';
    import { ActivityIcon, BarChart2Icon, CalendarIcon, FileTextIcon, UserIcon } from 'svelte-feather-icons';
    import { m } from '$lib/paraglide/messages.js';

    const tabs = [
        { href: '/app/plan', label: m.nav_plan(), icon: CalendarIcon },
        { href: '/app/analytics', label: m.nav_analytics(), icon: BarChart2Icon },
        { href: '/app/analytics/activities', label: m.nav_activities(), icon: ActivityIcon },
        { href: '/app/analytics/reports', label: m.nav_reports(), icon: FileTextIcon },
        { href: '/app/my-account', label: m.account_section_account(), icon: UserIcon },
    ];

    // The longest match wins, so a report lights up Reports and not Analytics as well.
    $: current = tabs
        .map((tab) => tab.href)
        .filter((href) => $page.url.pathname === href || $page.url.pathname.startsWith(`${href}/`))
        .sort((a, b) => b.length - a.length)[0];
</script>

<nav
    class="bottom-nav fixed inset-x-0 bottom-0 z-20 border-t border-surface-300-600-token bg-surface-50-900-token md:hidden"
    aria-label={m.nav_main_aria()}>
    <ul class="flex">
        {#each tabs as { href, label, icon } (href)}
            <li class="min-w-0 flex-1">
                <a
                    {href}
                    aria-current={href === current ? 'page' : undefined}
                    class="flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold leading-none
                        {href === current
                        ? 'text-primary-500 dark:text-primary-400'
                        : 'text-surface-600 dark:text-surface-200'}">
                    <svelte:component this={icon} size="22" />
                    <span class="max-w-full truncate">{label}</span>
                </a>
            </li>
        {/each}
    </ul>
</nav>
