import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => ({ refreshPlan: vi.fn() }));
vi.mock('$lib/planner/refresh-plan', () => refresh);
const client = vi.hoisted(() => ({ dismissRecutSuggestion: vi.fn() }));
vi.mock('$lib/planner/adapt-client', () => client);

import RecutSuggestion from './RecutSuggestion.svelte';

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

it('hides at once and comes back with the error on a failure', async () => {
    let answer: (value: unknown) => void = () => undefined;
    client.dismissRecutSuggestion.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(RecutSuggestion, { driftWeeks: 2, userId: 'user-1' });
    await fireEvent.click(screen.getByRole('button', { name: /keep going/i }));
    expect(screen.queryByRole('status')).toBeNull();

    answer({ error: 'Could not save. Try again.', offline: true });
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(refresh.refreshPlan).not.toHaveBeenCalled();
});
