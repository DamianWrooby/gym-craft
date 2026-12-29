import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';

const db = vi.hoisted(() => ({
    user: { findMany: vi.fn(), update: vi.fn() },
    passwordResetToken: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
}));
vi.mock('$lib/database', () => ({ db }));
vi.mock('$lib/server/mail', () => ({ sendPasswordResetEmail: vi.fn() }));
vi.mock('bcrypt', () => ({ default: { hash: vi.fn(async () => 'new-hash') } }));

import { sendPasswordResetEmail } from '$lib/server/mail';
import { requestPasswordReset, resetPassword } from './password-reset';

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const sendMail = vi.mocked(sendPasswordResetEmail);

beforeEach(() => {
    vi.resetAllMocks();
    db.user.findMany.mockResolvedValue([{ id: 'u1', email: 'Stored@example.com' }]);
    db.passwordResetToken.findFirst.mockResolvedValue(null);
    sendMail.mockResolvedValue(undefined);
    db.passwordResetToken.create.mockResolvedValue({ id: 't1' });
    db.passwordResetToken.deleteMany.mockResolvedValue({ count: 1 });
    db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
});

describe('requestPasswordReset', () => {
    it('emails the raw token to the stored address and stores only its hash', async () => {
        await requestPasswordReset('stored@example.com');

        const [address, token] = sendMail.mock.calls[0];
        expect(address).toBe('Stored@example.com');
        expect(token).toMatch(/^[0-9a-f]{64}$/);
        expect(db.passwordResetToken.create.mock.calls[0][0].data.tokenHash).toBe(sha256(token));
    });

    it('sends nothing for an unknown address', async () => {
        db.user.findMany.mockResolvedValue([]);
        await requestPasswordReset('nobody@example.com');
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('escapes wildcards so one request cannot match every account', async () => {
        await requestPasswordReset('%@a_b.com');
        expect(db.user.findMany.mock.calls[0][0].where.email.equals).toBe('\\%@a\\_b.com');
    });

    it('does not send again during the cooldown', async () => {
        db.passwordResetToken.findFirst.mockResolvedValue({ id: 'recent' });
        await requestPasswordReset('stored@example.com');
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('hides a failed send from the caller and drops the token so a retry can go out', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        sendMail.mockRejectedValue(new Error('mailgun down'));
        await expect(requestPasswordReset('stored@example.com')).resolves.toBeUndefined();
        expect(db.passwordResetToken.deleteMany).toHaveBeenLastCalledWith({ where: { id: 't1' } });
        expect(log).toHaveBeenCalled();
    });
});

describe('resetPassword', () => {
    it('sets the password, replaces the session token and spends every link of the account', async () => {
        db.passwordResetToken.findUnique.mockResolvedValue({ userId: 'u1' });
        expect(await resetPassword('raw', 'Secret1!')).toBe(true);
        expect(db.user.update).toHaveBeenCalledWith({
            where: { id: 'u1' },
            data: { passwordHash: 'new-hash', userAuthToken: expect.stringMatching(/^[0-9a-f]{64}$/) },
        });
        expect(db.passwordResetToken.deleteMany).toHaveBeenLastCalledWith({ where: { userId: 'u1' } });
    });

    it('changes nothing for an unknown or expired link', async () => {
        db.passwordResetToken.findUnique.mockResolvedValue(null);
        expect(await resetPassword('raw', 'Secret1!')).toBe(false);
        expect(db.user.update).not.toHaveBeenCalled();
    });

    it('changes nothing when another request spent the link first', async () => {
        db.passwordResetToken.findUnique.mockResolvedValue({ userId: 'u1' });
        db.passwordResetToken.deleteMany.mockResolvedValue({ count: 0 });
        expect(await resetPassword('raw', 'Secret1!')).toBe(false);
        expect(db.user.update).not.toHaveBeenCalled();
    });
});
