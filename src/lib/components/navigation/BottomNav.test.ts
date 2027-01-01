import { cleanup, render, screen } from '@testing-library/svelte';
import { readable } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';

const location = vi.hoisted(() => ({ pathname: '/app' }));
vi.mock('$app/stores', () => ({
    page: {
        subscribe: (run: (value: unknown) => void) =>
            readable({ url: new URL(`http://localhost${location.pathname}`) }).subscribe(run),
    },
}));

import BottomNav from './BottomNav.svelte';

const currentTabs = () =>
    screen
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.getAttribute('href'));

describe('BottomNav', () => {
    afterEach(() => {
        cleanup();
        location.pathname = '/app';
    });

    it.each([
        ['/app/plan', '/app/plan'],
        ['/app/plan/setup', '/app/plan'],
        ['/app/analytics', '/app/analytics'],
        ['/app/analytics/activities/123', '/app/analytics/activities'],
        ['/app/analytics/reports/abc', '/app/analytics/reports'],
        ['/app/my-account', '/app/my-account'],
    ])('on %s marks only %s as current', (pathname, href) => {
        location.pathname = pathname;
        render(BottomNav);
        expect(currentTabs()).toEqual([href]);
    });

    it('marks no tab on a page outside the tabs', () => {
        render(BottomNav);
        expect(currentTabs()).toEqual([]);
    });
});
