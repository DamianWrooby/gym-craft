import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import type { Action } from '../$types';

vi.mock('$lib/database', () => ({
    db: {
        user: {
            findUnique: vi.fn(),
            update: vi.fn(),
        },
    },
}));

vi.mock('bcrypt', () => ({
    default: {
        compare: vi.fn(),
    },
}));

vi.mock('$lib/server/email-verification', () => ({ sendVerification: vi.fn() }));

vi.mock('$lib/utils/environment', () => ({
    isProduction: vi.fn(),
}));

vi.mock('$lib/utils/form-validation', () => ({
    isString: vi.fn(),
}));

const { db } = await import('$lib/database');
import { actions } from './+page.server';
import { sendVerification } from '$lib/server/email-verification';
import { isProduction } from '$lib/utils/environment';
import { isString } from '$lib/utils/form-validation';
import bcrypt from 'bcrypt';
import crypto from 'crypto';

const mockFindUniqueUser = db.user.findUnique as unknown as Mock;
const mockUpdateUser = db.user.update as unknown as Mock;

const john = { id: 'u1', username: 'john', email: 'john@x.com', emailVerified: true, passwordHash: 'hashed' };

function mockRequestWithFormData({
    username = 'john',
    password = 'secret123',
}: {
    username?: string;
    password?: string;
}) {
    const formData = new FormData();
    formData.set('username', username as string);
    formData.set('password', password as string);

    const cookies = {
        set: vi.fn(),
    } as any;

    return {
        request: {
            formData: async () => formData,
        },
        cookies,
    } as any;
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.resetAllMocks();

    vi.spyOn(crypto, 'randomUUID').mockReturnValue('test-uuid' as `${string}-${string}-${string}-${string}-${string}`);

    vi.mocked(isString).mockReturnValue(true);
    vi.mocked(isProduction).mockReturnValue(true);

    mockFindUniqueUser.mockResolvedValue(john);
    (bcrypt.compare as unknown as Mock).mockResolvedValue(true);
    mockUpdateUser.mockResolvedValue({ userAuthToken: 'uuid' });
});

describe('login action', () => {
    const login = actions.login as Action;

    it('returns fail if any field is not a string', async () => {
        const event = mockRequestWithFormData({});
        vi.mocked(isString).mockReturnValue(false);
        const result = await login(event);
        expect(result).toMatchInlineSnapshot(`
ActionFailure {
  "data": {
    "invalid": true,
  },
  "status": 400,
}
`);
    });

    it('returns fail if user not found', async () => {
        const event = mockRequestWithFormData({});
        mockFindUniqueUser.mockResolvedValue(null);
        const result = await login(event);
        expect(result).toMatchInlineSnapshot(`
ActionFailure {
  "data": {
    "credentials": true,
  },
  "status": 400,
}
`);
    });

    it('returns fail if password mismatch', async () => {
        const event = mockRequestWithFormData({});
        (bcrypt.compare as unknown as Mock).mockResolvedValue(false);
        const result = await login(event);
        expect(result).toMatchInlineSnapshot(`
ActionFailure {
  "data": {
    "credentials": true,
  },
  "status": 400,
}
`);
    });

    it('sets cookie and redirects on success', async () => {
        const event = mockRequestWithFormData({});

        try {
            await login(event);
        } catch (e: any) {
            expect(mockUpdateUser).toHaveBeenCalledWith({
                where: { username: 'john' },
                data: { userAuthToken: 'df1c3ea58c80b791504742601b7bc41239eab2522822010e17d6b365fe2782f9' },
            });
            expect(event.cookies.set).toHaveBeenCalledWith('session', 'test-uuid', {
                path: '/',
                httpOnly: true,
                sameSite: 'lax',
                secure: true,
                maxAge: 60 * 60 * 24 * 30,
            });
            expect(e).toMatchObject({ status: 302, location: '/app' });
        }
    });
});

describe('an unverified account', () => {
    const login = actions.login as Action;
    const resend = actions.resend as Action;

    beforeEach(() => mockFindUniqueUser.mockResolvedValue({ ...john, emailVerified: false }));

    it('cannot log in', async () => {
        const event = mockRequestWithFormData({});
        expect(await login(event)).toMatchObject({ status: 403, data: { unverified: true } });
        expect(mockUpdateUser).not.toHaveBeenCalled();
        expect(event.cookies.set).not.toHaveBeenCalled();
    });

    it.each([
        ['login', login],
        ['resend', resend],
    ])('stays hidden from a wrong password on %s', async (_name, action) => {
        (bcrypt.compare as unknown as Mock).mockResolvedValue(false);
        expect(await action(mockRequestWithFormData({}))).toMatchObject({ status: 400, data: { credentials: true } });
        expect(sendVerification).not.toHaveBeenCalled();
    });

    it('gets a new link with the right password', async () => {
        vi.mocked(sendVerification).mockResolvedValue('sent');
        expect(await resend(mockRequestWithFormData({}))).toEqual({ resent: true });
        expect(sendVerification).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1', email: 'john@x.com' }));
    });

    it('is told when it asked too often or the email failed', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.mocked(sendVerification).mockResolvedValue('limited');
        expect(await resend(mockRequestWithFormData({}))).toMatchObject({ status: 429, data: { resendLimited: true } });
        vi.mocked(sendVerification).mockRejectedValue(new Error('mailgun down'));
        expect(await resend(mockRequestWithFormData({}))).toMatchObject({ status: 502, data: { resendFailed: true } });
    });

    it('sends nothing for a verified account', async () => {
        mockFindUniqueUser.mockResolvedValue(john);
        expect(await resend(mockRequestWithFormData({}))).toEqual({ alreadyVerified: true });
        expect(sendVerification).not.toHaveBeenCalled();
    });
});
