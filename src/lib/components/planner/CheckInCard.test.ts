import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => ({ refreshPlan: vi.fn() }));
vi.mock('$lib/planner/refresh-plan', () => refresh);
const client = vi.hoisted(() => ({ saveCheckIn: vi.fn(), dismissCheckInProposal: vi.fn(), requestRevision: vi.fn() }));
vi.mock('$lib/planner/adapt-client', () => client);

import CheckInCard from './CheckInCard.svelte';

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

const none = { proposed: false, poorDays: 0, illDay: false };
const poor = { proposed: true, poorDays: 2, illDay: false };
const show = (checkIn: object) => render(CheckInCard, { checkIn, userId: 'user-1', revisionPending: false } as never);
const button = (name: string) => screen.getByRole('button', { name });

/** A client call the test answers when it wants to. */
function pending(mock: ReturnType<typeof vi.fn>) {
    let answer: (value: unknown) => void = () => undefined;
    mock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    return (value: unknown) => answer(value);
}

describe('CheckInCard', () => {
    it('shows the answer before it is saved and takes no second one meanwhile', async () => {
        const answer = pending(client.saveCheckIn);
        const { component } = show({ today: null, proposal: none });
        await fireEvent.click(button('Good'));
        expect(button('Good')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('status')).toHaveTextContent('Saving');
        expect(button('So-so')).toBeDisabled();

        refresh.refreshPlan.mockImplementation(async () =>
            component.$set({ checkIn: { today: { feeling: 'GOOD', reason: null }, proposal: none } }),
        );
        answer({ ok: true });
        await waitFor(() => expect(button('So-so')).toBeEnabled());
        expect(button('Good')).toHaveAttribute('aria-pressed', 'true');
        expect(client.saveCheckIn).toHaveBeenCalledOnce();
    });

    it('goes back to the earlier answer on a failure', async () => {
        const answer = pending(client.saveCheckIn);
        show({ today: { feeling: 'GOOD', reason: null }, proposal: none });
        await fireEvent.click(button('Poor'));
        await fireEvent.click(button('Tired'));
        expect(button('Poor')).toHaveAttribute('aria-pressed', 'true');
        answer({ error: 'Could not save your check-in.' });
        expect(await screen.findByText('Could not save your check-in.')).toBeInTheDocument();
        expect(button('Good')).toHaveAttribute('aria-pressed', 'true');
        expect(refresh.refreshPlan).not.toHaveBeenCalled();
    });

    it('hides a dismissed proposal at once and brings it back on a failure', async () => {
        const answer = pending(client.dismissCheckInProposal);
        show({ today: { feeling: 'POOR', reason: null }, proposal: poor });
        await fireEvent.click(button('Keep the week'));
        expect(screen.queryByRole('button', { name: 'Keep the week' })).toBeNull();
        answer({ error: 'Could not save. Try again.' });
        expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
        expect(button('Keep the week')).toBeEnabled();
    });
});
