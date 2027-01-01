<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import { getLocale } from '$lib/paraglide/runtime.js';
    import { page } from '$app/stores';
    import { afterNavigate, goto } from '$app/navigation';
    import { ArrowLeftIcon, DownloadIcon } from 'svelte-feather-icons';
    import { getToastStore } from '@skeletonlabs/skeleton';
    import { makeUpgradeToast } from '$lib/utils/toasts';
    import { downloadReportPdf } from '$lib/utils/report-pdf';
    import { resolveBackTarget } from '$lib/utils/back-target';
    import Card from '@components/card/Card.svelte';
    import Seo from '$lib/components/seo/Seo.svelte';
    import Markdown from '$lib/components/markdown/Markdown.svelte';
    import DailyVolumeChart from '$lib/components/training-report/DailyVolumeChart.svelte';
    import HrZoneDonut from '$lib/components/training-report/HrZoneDonut.svelte';
    import PaceHrScatter from '$lib/components/training-report/PaceHrScatter.svelte';
    import StatDeltas from '$lib/components/training-report/StatDeltas.svelte';
    import TrainingLoadCard from '$lib/components/training-report/TrainingLoadCard.svelte';
    import RecommendationsPanel from '$lib/components/training-report/RecommendationsPanel.svelte';
    import { splitRecommendations } from '$lib/utils/split-recommendations';
    import { goalTypeLabel } from '$lib/i18n/labels';
    import type { MetricsBundle } from '$lib/server/analytics/types';
    import type { GoalType } from '@prisma/client';

    type ReportGoalSnapshot = {
        id: string;
        goalType: GoalType;
        targetEventName: string | null;
        targetEventDate: string | null;
        targetDistanceM: number | null;
        targetTimeSec: number | null;
        priority: number;
        notes: string | null;
    };

    type GoalContext = {
        notes: string | null;
        goals: ReportGoalSnapshot[];
    };

    const report = $page.data.report as {
        id: string;
        periodStart: string;
        periodEnd: string;
        summary: string;
        metrics: MetricsBundle;
        goalContext: GoalContext;
        createdAt: string;
    };

    let backTarget = '/app/analytics/reports';
    afterNavigate(({ from }) => {
        backTarget = resolveBackTarget(from?.url.pathname, '/app/analytics/reports');
    });

    const toastStore = getToastStore();
    const user = $page.data.user;
    $: isSupporter = user.subscriptionTier === 'SUPPORTER';
    $: exportUrl = `/api/user/${user.id}/reports/weekly/${report.id}/export`;

    function exportBlocked() {
        makeUpgradeToast(toastStore, m.report_export_supporter());
    }

    function exportPdf() {
        downloadReportPdf(report);
    }

    function formatPeriod(start: string, end: string): string {
        const fmt = (s: string) =>
            new Date(`${s}T00:00:00Z`).toLocaleDateString(getLocale(), {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
            });
        return `${fmt(start)} – ${fmt(end)}`;
    }
</script>

<Seo title={`${m.report_modal_heading_short()} | GymCraft™`} metaDescription="Coach-style weekly training review." />

<Card width="3/4">
    <div class="flex justify-between items-center pb-4">
        <button type="button" class="-m-2.5 p-2.5" on:click={() => goto(backTarget)} aria-label={m.common_go_back()}>
            <ArrowLeftIcon class="cursor-pointer text-surface-400 hover:text-surface-300" />
        </button>
        <div class="flex items-center gap-3">
            {#if isSupporter}
                <a
                    href={exportUrl}
                    download
                    class="btn btn-sm variant-soft-primary"
                    aria-label={m.report_export_md_aria()}>
                    <DownloadIcon size="16" />
                    <span>{m.report_export_md()}</span>
                </a>
                <button
                    type="button"
                    class="btn btn-sm variant-soft-primary"
                    on:click={exportPdf}
                    aria-label={m.report_export_pdf_aria()}>
                    <DownloadIcon size="16" />
                    <span>{m.report_export_pdf()}</span>
                </button>
            {:else}
                <button
                    type="button"
                    class="btn btn-sm variant-soft-surface opacity-60"
                    on:click={exportBlocked}
                    aria-label={m.report_export_locked_aria()}>
                    <DownloadIcon size="16" />
                    <span>{m.report_export()}</span>
                </button>
            {/if}
            <p class="text-xs opacity-60">
                {m.report_generated_at({ date: new Date(report.createdAt).toLocaleString(getLocale()) })}
            </p>
        </div>
    </div>

    <header class="mb-10">
        <h1 class="h2 text-xl font-bold">
            {m.report_week_of({ period: formatPeriod(report.periodStart, report.periodEnd) })}
        </h1>
        {#if report.goalContext.goals.length > 0}
            <div class="flex flex-wrap gap-2 mt-2">
                {#each report.goalContext.goals as goal (goal.id)}
                    <span class="chip variant-soft-primary">
                        {goalTypeLabel(goal.goalType)}{goal.targetEventName ? ` — ${goal.targetEventName}` : ''}
                    </span>
                {/each}
            </div>
        {/if}
        {#if report.goalContext.notes}
            <p class="text-sm opacity-80 mt-2">{m.report_notes({ notes: report.goalContext.notes })}</p>
        {/if}
    </header>

    {#if report.metrics.loadProfile}
        <section class="mb-10">
            <TrainingLoadCard loadProfile={report.metrics.loadProfile} />
        </section>
    {/if}

    {#if report.metrics.flags.noActivities}
        <p class="text-center italic opacity-70 my-8">{m.report_no_activities()}</p>
    {:else}
        {#if report.metrics.flags.noRunningActivities}
            <p class="italic opacity-70 mb-10">
                {m.report_no_running()}
            </p>
        {:else}
            {#if report.metrics.deltas}
                <section class="mb-16">
                    <h2 class="h3 font-semibold mb-4">{m.report_week_over_week()}</h2>
                    <StatDeltas deltas={report.metrics.deltas} />
                </section>
            {/if}

            <section class="mb-16">
                <h2 class="h3 font-semibold mb-4">{m.report_daily_volume()}</h2>
                <DailyVolumeChart byDay={report.metrics.volume.byDay} />
            </section>

            {#if !report.metrics.flags.missingHRZones && report.metrics.intensity.hrZoneSeconds}
                <section class="mb-16">
                    <h2 class="h3 font-semibold mb-4">{m.report_hr_zones()}</h2>
                    <HrZoneDonut
                        hrZoneSeconds={report.metrics.intensity.hrZoneSeconds}
                        hrZonePercents={report.metrics.intensity.hrZonePercents} />
                </section>
            {/if}

            <section class="mb-16">
                <h2 class="h3 font-semibold mb-4">{m.report_pace_vs_hr()}</h2>
                <PaceHrScatter efficiency={report.metrics.efficiency} />
            </section>
        {/if}

        {@const split = splitRecommendations(report.summary)}
        <section class="mb-10">
            <h2 class="h3 font-semibold mb-4">{m.report_coach_review()}</h2>
            <Markdown source={split.review} />
        </section>

        {#if split.recommendations}
            <section class="mb-16">
                <RecommendationsPanel source={split.recommendations} />
            </section>
        {/if}
    {/if}
</Card>
