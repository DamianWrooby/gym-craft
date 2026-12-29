import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/password-reset', () => ({
    RESET_COOKIE: 'passwordReset',
    RESET_COOKIE_PATH: '/app/reset-password',
    getPasswordResetUsername: vi.fn(),
    resetPassword: vi.fn(),
}));

import { resetPassword } from '$lib/server/password-reset';
import { actions } from './+page.server';

const VALID = 'Secret1!';

function submit(password: string, confirmPassword: string, token: string | undefined = 'raw') {
    const formData = new FormData();
    formData.set('password', password);
    formData.set('confirmPassword', confirmPassword);
    const cookies = { get: () => token, delete: vi.fn() };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { cookies, result: actions.default({ request: { formData: async () => formData }, cookies } as any) };
}

beforeEach(() => vi.resetAllMocks());

describe('reset password action', () => {
    it.each([
        ['weak', 'weak', { passwordComplexity: true }],
        [VALID, 'Other1!aa', { passwordsExact: true }],
    ])('rejects %s / %s and keeps the link usable', async (password, confirm, data) => {
        const { cookies, result } = submit(password, confirm);
        expect(await result).toMatchObject({ status: 400, data });
        expect(resetPassword).not.toHaveBeenCalled();
        expect(cookies.delete).not.toHaveBeenCalled();
    });

    it('reports a link that is no longer valid', async () => {
        vi.mocked(resetPassword).mockResolvedValue(false);
        expect(await submit(VALID, VALID).result).toMatchObject({ status: 400, data: { linkInvalid: true } });
    });

    it('changes the password and goes to login', async () => {
        vi.mocked(resetPassword).mockResolvedValue(true);
        const { cookies, result } = submit(VALID, VALID);
        await expect(result).rejects.toMatchObject({ status: 303, location: '/app/login' });
        expect(resetPassword).toHaveBeenCalledWith('raw', VALID);
        expect(cookies.delete).toHaveBeenCalled();
    });
});
