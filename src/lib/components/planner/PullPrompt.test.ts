import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/planner/refresh-plan', () => ({ refreshPlan: vi.fn(async () => undefined) }));
const client = vi.hoisted(() => ({ pullWeek: vi.fn(), generateWeek: vi.fn() }));
vi.mock('$lib/planner/generation-client', () => client);

import PullPrompt from './PullPrompt.svelte';

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const planWith = (suggestion: object | null) => ({
    weeks: [{ id: 'w' }],
    pull: { weekIndex: 0, unconfirmed: [], suggestion },
});
const show = (suggestion: object | null) =>
    render(PullPrompt, { plan: planWith(suggestion), userId: 'user-1', proxySession: null } as never);
const option = (name: string) => screen.getByRole('button', { name });
const write = async () => {
    client.pullWeek.mockResolvedValue({ aiRequestId: 'a' });
    await fireEvent.click(option('Write week 1'));
    return client.pullWeek.mock.lastCall![2].outlook;
};

describe('PullPrompt outlook', () => {
    it('starts at normal without a suggestion', async () => {
        show(null);
        expect(screen.queryByText(/Suggested/)).toBeNull();
        expect(await write()).toBe('NORMAL');
    });

    it('starts at the suggested outlook, says why, and sends it in one tap', async () => {
        show({ outlook: 'BUSY', poorDays: 3 });
        expect(option('Busy')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText(/Suggested for a lighter week/)).toHaveTextContent('3');
        expect(await write()).toBe('BUSY');
    });

    it("keeps the athlete's own answer when a later check-in changes the suggestion", async () => {
        const { component } = show({ outlook: 'ILL', poorDays: 1 });
        await fireEvent.click(option('Normal'));
        expect(screen.queryByText(/Suggested/)).toBeNull();
        await component.$set({ plan: planWith({ outlook: 'BUSY', poorDays: 2 }) } as never);
        expect(option('Normal')).toHaveAttribute('aria-pressed', 'true');
        expect(await write()).toBe('NORMAL');
    });

    it('follows a suggestion that arrives before the athlete answers', async () => {
        const { component } = show(null);
        await component.$set({ plan: planWith({ outlook: 'ILL', poorDays: 1 }) } as never);
        expect(option('Ill')).toHaveAttribute('aria-pressed', 'true');
    });
});
