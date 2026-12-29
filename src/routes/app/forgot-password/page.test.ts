import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/password-reset', () => ({ allowResetRequestFrom: vi.fn(), requestPasswordReset: vi.fn() }));

import { allowResetRequestFrom, requestPasswordReset } from '$lib/server/password-reset';
import { actions } from './+page.server';

function submit(email: string) {
    const formData = new FormData();
    formData.set('email', email);
    const event = { request: { formData: async () => formData }, getClientAddress: () => '203.0.113.7' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return actions.default(event as any);
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(allowResetRequestFrom).mockResolvedValue(true);
});

describe('forgot password action', () => {
    it('asks for a reset link', async () => {
        expect(await submit(' a@example.com ')).toEqual({ sent: true });
        expect(allowResetRequestFrom).toHaveBeenCalledWith('203.0.113.7');
        expect(requestPasswordReset).toHaveBeenCalledWith('a@example.com');
    });

    it('sends nothing once the address is over its limit', async () => {
        vi.mocked(allowResetRequestFrom).mockResolvedValue(false);
        expect(await submit('a@example.com')).toMatchObject({ status: 429, data: { tooManyRequests: true } });
        expect(requestPasswordReset).not.toHaveBeenCalled();
    });

    it('rejects an invalid address', async () => {
        expect(await submit('nope')).toMatchObject({ status: 400, data: { emailInvalid: true } });
        expect(requestPasswordReset).not.toHaveBeenCalled();
    });
});
