<script lang="ts">
    import { m } from '$lib/paraglide/messages.js';
    import type { ActivitySample } from '$lib/server/garmin/fetch-activity-detail';

    export let samples: ActivitySample[];

    const MAX_WIDTH = 720;
    const HEIGHT = 240;

    // Draw at the real width on phones: scaling the full-size drawing down makes its text unreadable.
    let clientWidth = 0;
    $: WIDTH = clientWidth ? Math.min(clientWidth, MAX_WIDTH) : MAX_WIDTH;
    $: narrow = WIDTH < 480;
    // The narrow layout stacks the two axis titles, which do not fit side by side in every language.
    $: PADDING = narrow ? { top: 36, right: 34, bottom: 32, left: 28 } : { top: 16, right: 56, bottom: 32, left: 48 };

    $: hrSamples = samples.filter((s) => s.heartRate != null);
    $: speedSamples = samples.filter((s) => s.speed != null && s.speed > 0);

    $: maxTime = samples.length > 0 ? samples[samples.length - 1].timestampSec : 0;

    $: hrRange = bounds(hrSamples.map((s) => s.heartRate as number));
    $: paceRange = bounds(speedSamples.map((s) => 1000 / (s.speed as number)));

    $: elevSamples = samples.filter((s) => s.elevationM != null);
    $: elevRange = bounds(elevSamples.map((s) => s.elevationM as number));

    function bounds(values: number[]): { min: number; max: number } {
        if (values.length === 0) return { min: 0, max: 1 };
        const min = Math.min(...values);
        const max = Math.max(...values);
        if (min === max) return { min: min - 1, max: max + 1 };
        return { min, max };
    }

    $: xScale = (t: number): number => {
        if (maxTime === 0) return PADDING.left;
        const usable = WIDTH - PADDING.left - PADDING.right;
        return PADDING.left + (t / maxTime) * usable;
    };

    $: yScaleHr = (hr: number): number => {
        const usable = HEIGHT - PADDING.top - PADDING.bottom;
        return PADDING.top + usable - ((hr - hrRange.min) / (hrRange.max - hrRange.min)) * usable;
    };

    $: yScalePace = (secPerKm: number): number => {
        const usable = HEIGHT - PADDING.top - PADDING.bottom;
        return PADDING.top + ((secPerKm - paceRange.min) / (paceRange.max - paceRange.min)) * usable;
    };

    // Elevation is drawn as a subtle terrain silhouette occupying only the bottom band of the plot,
    // so it reads as background context and does not compete with the HR/pace lines.
    $: yScaleElev = (m: number): number => {
        const plotBottom = HEIGHT - PADDING.bottom;
        const band = (HEIGHT - PADDING.top - PADDING.bottom) * 0.4;
        return plotBottom - ((m - elevRange.min) / (elevRange.max - elevRange.min)) * band;
    };

    $: hrPathD = hrSamples
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xScale(s.timestampSec)} ${yScaleHr(s.heartRate as number)}`)
        .join(' ');

    $: pacePathD = speedSamples
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xScale(s.timestampSec)} ${yScalePace(1000 / (s.speed as number))}`)
        .join(' ');

    $: elevAreaD =
        elevSamples.length > 1
            ? elevSamples
                  .map(
                      (s, i) =>
                          `${i === 0 ? 'M' : 'L'} ${xScale(s.timestampSec)} ${yScaleElev(s.elevationM as number)}`,
                  )
                  .join(' ') +
              ` L ${xScale(elevSamples[elevSamples.length - 1].timestampSec)} ${HEIGHT - PADDING.bottom}` +
              ` L ${xScale(elevSamples[0].timestampSec)} ${HEIGHT - PADDING.bottom} Z`
            : '';

    function formatTime(sec: number): string {
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    function formatPace(secPerKm: number): string {
        const m = Math.floor(secPerKm / 60);
        const s = Math.floor(secPerKm % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }
</script>

{#if samples.length === 0}
    <p class="text-sm opacity-70 italic">{m.overlay_none()}</p>
{:else}
    <div
        class="rounded-xl border border-surface-300 dark:border-surface-700 p-3 bg-surface-100 dark:bg-surface-800 overflow-x-auto">
        <div bind:clientWidth>
            <svg viewBox="0 0 {WIDTH} {HEIGHT}" class="w-full h-auto" aria-label={m.overlay_aria()}>
                {#if elevAreaD}
                    <path d={elevAreaD} class="fill-tertiary-500 opacity-15" />
                    <text
                        x={PADDING.left}
                        y={HEIGHT - PADDING.bottom - 4}
                        class="fill-tertiary-500 text-[10px] opacity-70"
                        >Elevation {Math.round(elevRange.min)}–{Math.round(elevRange.max)} m</text>
                {/if}

                <text x={PADDING.left} y={12} class="fill-error-500 text-xs">{m.overlay_hr()}</text>
                <text x={WIDTH - PADDING.right} y={narrow ? 27 : 12} class="fill-primary-500 text-xs" text-anchor="end"
                    >{m.overlay_pace()}</text>

                <line
                    x1={PADDING.left}
                    y1={HEIGHT - PADDING.bottom}
                    x2={WIDTH - PADDING.right}
                    y2={HEIGHT - PADDING.bottom}
                    class="stroke-surface-500 opacity-40" />

                <text
                    x={PADDING.left - 6}
                    y={yScaleHr(hrRange.max)}
                    class="fill-current text-[10px] opacity-60"
                    text-anchor="end">{Math.round(hrRange.max)}</text>
                <text
                    x={PADDING.left - 6}
                    y={yScaleHr(hrRange.min)}
                    class="fill-current text-[10px] opacity-60"
                    text-anchor="end">{Math.round(hrRange.min)}</text>

                <text
                    x={WIDTH - PADDING.right + 6}
                    y={yScalePace(paceRange.min)}
                    class="fill-current text-[10px] opacity-60">{formatPace(paceRange.min)}</text>
                <text
                    x={WIDTH - PADDING.right + 6}
                    y={yScalePace(paceRange.max)}
                    class="fill-current text-[10px] opacity-60">{formatPace(paceRange.max)}</text>

                <text x={PADDING.left} y={HEIGHT - 8} class="fill-current text-[10px] opacity-60">0:00</text>
                <text
                    x={xScale(maxTime / 2)}
                    y={HEIGHT - 8}
                    class="fill-current text-[10px] opacity-60"
                    text-anchor="middle">{formatTime(maxTime / 2)}</text>
                <text
                    x={WIDTH - PADDING.right}
                    y={HEIGHT - 8}
                    class="fill-current text-[10px] opacity-60"
                    text-anchor="end">{formatTime(maxTime)}</text>

                {#if speedSamples.length > 1}
                    <path d={pacePathD} class="fill-none stroke-primary-500 opacity-70" stroke-width="1.5" />
                {/if}
                {#if hrSamples.length > 1}
                    <path d={hrPathD} class="fill-none stroke-error-500" stroke-width="1.5" />
                {/if}
            </svg>
        </div>
    </div>
{/if}
