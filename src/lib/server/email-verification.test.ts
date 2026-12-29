import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { findFirst: vi.fn() },
    verificationToken: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
}));
vi.mock('$lib/database', () => ({ db }));
vi.mock('$lib/server/mail', () => ({ sendVerificationEmail: vi.fn(), sendAccountExistsEmail: vi.fn() }));
vi.mock('bcrypt', () => ({ default: { hash: vi.fn(async () => 'hash') } }));

import { sendAccountExistsEmail, sendVerificationEmail } from '$lib/server/mail';
import { VERIFICATION_DAILY_CAP, sendVerification } from './email-verification';

const user = { id: 'u1', email: 'a_b@example.com' };

beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(sendVerificationEmail).mockResolvedValue(undefined);
    vi.mocked(sendAccountExistsEmail).mockResolvedValue(undefined);
    db.user.findFirst.mockResolvedValue(null);
    db.verificationToken.findMany.mockResolvedValue([]);
    db.verificationToken.create.mockResolvedValue({ id: 't1' });
    db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
});

describe('sendVerification', () => {
    it('emails a link and cancels the earlier ones', async () => {
        expect(await sendVerification(user)).toBe('sent');
        expect(sendVerificationEmail).toHaveBeenCalledWith(user.email, 'u1', expect.stringMatching(/^[0-9a-f]{64}$/));
        expect(db.verificationToken.updateMany.mock.calls[0][0].where).toEqual({ userId: 'u1', isUsed: false });
    });

    it('sends a notice without a link when another account verified the address', async () => {
        db.user.findFirst.mockResolvedValue({ id: 'owner' });
        expect(await sendVerification(user)).toBe('sent');
        expect(sendAccountExistsEmail).toHaveBeenCalledWith(user.email);
        expect(sendVerificationEmail).not.toHaveBeenCalled();
        expect(db.user.findFirst.mock.calls[0][0].where).toEqual({
            email: { equals: 'a\\_b@example.com', mode: 'insensitive' },
            emailVerified: true,
            id: { not: 'u1' },
        });
    });

    it.each([
        ['during the cooldown', [{ createdAt: new Date() }]],
        ['at the daily cap', Array(VERIFICATION_DAILY_CAP).fill({ createdAt: new Date(Date.now() - 3_600_000) })],
    ])('sends nothing %s', async (_case, recent) => {
        db.verificationToken.findMany.mockResolvedValue(recent);
        expect(await sendVerification(user)).toBe('limited');
        expect(sendVerificationEmail).not.toHaveBeenCalled();
        expect(db.verificationToken.updateMany).not.toHaveBeenCalled();
    });

    it('drops the token of a failed email so a retry can go out', async () => {
        vi.mocked(sendVerificationEmail).mockRejectedValue(new Error('mailgun down'));
        await expect(sendVerification(user)).rejects.toThrow('mailgun down');
        expect(db.verificationToken.deleteMany).toHaveBeenCalledWith({ where: { id: 't1' } });
    });
});
