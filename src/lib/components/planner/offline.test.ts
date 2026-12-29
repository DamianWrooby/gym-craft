// A reload that can't reach the server makes SvelteKit replace the plan with its error page.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => ({ refreshPlan: vi.fn(async () => undefined) }));
vi.mock('$lib/planner/refresh-plan', () => refresh);
vi.mock('$env/static/public', () => ({ PUBLIC_APP_ENV: 'development' }));

import CheckInCard from './CheckInCard.svelte';
import PullPrompt from './PullPrompt.svelte';
import RevisionPanel from './RevisionPanel.svelte';

const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

const revision = { weekId: 'w', generation: null, request: null, trigger: null, reason: null, revisedAt: null };
const panel = (changes: object = {}) =>
    render(RevisionPanel, {
        revision: { ...revision, ...changes },
        superseded: [],
        revisions: { used: 0, cap: 4 },
        userId: 'user-1',
        proxySession: 'proxy',
    } as never);
const pullPrompt = () =>
    render(PullPrompt, {
        plan: { weeks: [{ id: 'w' }], pull: { weekIndex: 0, unconfirmed: [], suggestion: null } },
        userId: 'user-1',
        proxySession: 'proxy',
    } as never);

it('keeps the plan when a rewrite cannot be requested', async () => {
    fetchMock.mockImplementation(offline);
    panel();
    const ask = screen.getByRole('button', { name: 'Rewrite the rest of my week' });
    await fireEvent.click(ask);
    expect(await screen.findByText('Could not request a revision. Try again.')).toBeInTheDocument();
    expect(ask).toBeEnabled();
    expect(refresh.refreshPlan).not.toHaveBeenCalled();
});

it('still reloads when the server refuses, so a revision from another tab shows', async () => {
    fetchMock.mockResolvedValue(new Response('{"message":"Already running"}', { status: 409 }));
    panel();
    await fireEvent.click(screen.getByRole('button', { name: 'Rewrite the rest of my week' }));
    await waitFor(() => expect(refresh.refreshPlan).toHaveBeenCalledOnce());
});

it('keeps a running revision on screen when the connection drops', async () => {
    fetchMock.mockImplementation(offline);
    panel({ generation: 'PENDING', request: { id: 'request-1', status: 'PENDING', retriesLeft: 2 } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/Rewriting the rest of this week/)).toBeInTheDocument();
    expect(refresh.refreshPlan).not.toHaveBeenCalled();
});

it('keeps the plan when a check-in rewrite cannot be requested', async () => {
    fetchMock.mockImplementation(offline);
    const checkIn = { today: null, proposal: { proposed: true, poorDays: 2, illDay: false } };
    render(CheckInCard, { checkIn, userId: 'user-1', revisionPending: false } as never);
    await fireEvent.click(screen.getByRole('button', { name: 'Rewrite it easier' }));
    expect(await screen.findByText('Could not request a revision. Try again.')).toBeInTheDocument();
    expect(refresh.refreshPlan).not.toHaveBeenCalled();
});

it('lets the athlete try again when a week cannot be requested', async () => {
    fetchMock.mockImplementation(offline);
    pullPrompt();
    await fireEvent.click(screen.getByRole('button', { name: 'Write week 1' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not write the week');
    expect(screen.getByRole('button', { name: 'Write week 1' })).toBeEnabled();
});

it('does not send a week twice when the connection drops after the request', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"data":{"aiRequestId":"a"}}')).mockImplementation(offline);
    pullPrompt();
    await fireEvent.click(screen.getByRole('button', { name: 'Write week 1' }));
    expect(screen.getByRole('button', { name: 'Writing the week…' })).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('Week 1 was requested');
    expect(screen.getByRole('button', { name: 'Write week 1' })).toBeDisabled();
    expect(refresh.refreshPlan).not.toHaveBeenCalled();
});
