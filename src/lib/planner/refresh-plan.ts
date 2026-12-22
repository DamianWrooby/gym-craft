import { invalidate } from '$app/navigation';
import { PLAN_DATA } from './plan-data';

let queue: Promise<void> = Promise.resolve();

/**
 * Reloads the plan, resolving once the page shows the new data. Calls run one after another: when
 * two invalidations overlap, SvelteKit resolves the first without applying its data, and an
 * optimistic state cleared then would flash the old one.
 */
export function refreshPlan(): Promise<void> {
    const next = queue.then(() => invalidate(PLAN_DATA));
    queue = next.catch(() => undefined);
    return next;
}
