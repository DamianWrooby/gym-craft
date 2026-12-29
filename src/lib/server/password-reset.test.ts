import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';

const db = vi.hoisted(() => ({
    user: { findMany: vi.fn(), update: vi.fn() },
    passwordResetToken: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    passwordResetAttempt: { create: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
}));
vi.mock('$lib/database', () => ({ db }));
vi.mock('$lib/server/mail', () => ({ sendPasswordResetEmail: vi.fn(), sendPasswordChangedEmail: vi.fn() }));
vi.mock('bcrypt', () => ({ default: { hash: vi.fn(async () => 'new-hash') } }));

import { sendPasswordChangedEmail, sendPasswordResetEmail } from '$lib/server/mail';
import {
    RESET_DAILY_CAP,
    RESET_IP_HOURLY_CAP,
    RESET_MIN_RESPONSE_MS,
    allowResetRequestFrom,
    clientKey,
    requestPasswordReset,
    resetPassword,
} from './password-reset';

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const sendMail = vi.mocked(sendPasswordResetEmail);
const sendNotice = vi.mocked(sendPasswordChangedEmail);

/** Runs a request to its end without waiting for the real minimum response time. */
async function request(email: string) {
    const done = requestPasswordReset(email);
    await vi.advanceTimersByTimeAsync(RESET_MIN_RESPONSE_MS);
    return done;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    db.user.findMany.mockResolvedValue([{ id: 'u1', email: 'Stored@example.com' }]);
    db.passwordResetToken.findMany.mockResolvedValue([]);
    db.user.update.mockResolvedValue({ email: 'Stored@example.com' });
    sendNotice.mockResolvedValue(undefined);
    sendMail.mockResolvedValue(undefined);
    db.passwordResetToken.create.mockResolvedValue({ id: 't1' });
    db.passwordResetToken.deleteMany.mockResolvedValue({ count: 1 });
    db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
});

afterEach(() => vi.useRealTimers());

describe('requestPasswordReset', () => {
    it('emails the raw token to the stored address and stores only its hash', async () => {
        await request('stored@example.com');

        const [address, token] = sendMail.mock.calls[0];
        expect(address).toBe('Stored@example.com');
        expect(token).toMatch(/^[0-9a-f]{64}$/);
        expect(db.passwordResetToken.create.mock.calls[0][0].data.tokenHash).toBe(sha256(token));
    });

    it('sends nothing for an unknown address', async () => {
        db.user.findMany.mockResolvedValue([]);
        await request('nobody@example.com');
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('escapes wildcards so one request cannot match every account', async () => {
        await request('%@a_b.com');
        expect(db.user.findMany.mock.calls[0][0].where.email.equals).toBe('\\%@a\\_b.com');
    });

    it('does not send again during the cooldown', async () => {
        db.passwordResetToken.findMany.mockResolvedValue([{ createdAt: new Date() }]);
        await request('stored@example.com');
        expect(sendMail).not.toHaveBeenCalled();
    });

    it('hides a failed send from the caller and drops the token so a retry can go out', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        sendMail.mockRejectedValue(new Error('mailgun down'));
        await expect(request('stored@example.com')).resolves.toBeUndefined();
        expect(db.passwordResetToken.deleteMany).toHaveBeenLastCalledWith({ where: { id: 't1' } });
        expect(log).toHaveBeenCalled();
    });

    it('stops at the daily cap', async () => {
        const anHourAgo = { createdAt: new Date(Date.now() - 60 * 60 * 1000) };
        db.passwordResetToken.findMany.mockResolvedValue(Array(RESET_DAILY_CAP).fill(anHourAgo));
        await request('stored@example.com');
        expect(sendMail).not.toHaveBeenCalled();

        db.passwordResetToken.findMany.mockResolvedValue(Array(RESET_DAILY_CAP - 1).fill(anHourAgo));
        await request('stored@example.com');
        expect(sendMail).toHaveBeenCalledTimes(1);
    });

    it('locks the account before it reads the earlier links', async () => {
        await request('stored@example.com');
        expect(db.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');
        expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
            db.passwordResetToken.findMany.mock.invocationCallOrder[0],
        );
    });

    it('only looks for verified addresses', async () => {
        await request('stored@example.com');
        expect(db.user.findMany.mock.calls[0][0].where.emailVerified).toBe(true);
    });

    it.each([
        ['an unknown address', () => db.user.findMany.mockResolvedValue([])],
        ['a sent email', () => undefined],
        ['a mail provider that hangs', () => sendMail.mockReturnValue(new Promise(() => undefined))],
        ['a database error for the account', () => db.$transaction.mockRejectedValue(new Error('db down'))],
    ])('answers after the same time for %s', async (_case, arrange) => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        arrange();
        let answered = false;
        const done = requestPasswordReset('stored@example.com').then(() => (answered = true));
        await vi.advanceTimersByTimeAsync(RESET_MIN_RESPONSE_MS - 1);
        expect(answered).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(answered).toBe(true);
        await done;
    });

    it('keeps the link of an email that timed out, because it may still arrive', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        sendMail.mockReturnValue(new Promise(() => undefined));
        await request('stored@example.com');
        expect(db.passwordResetToken.deleteMany).not.toHaveBeenCalledWith({ where: { id: 't1' } });
    });
});

describe('allowResetRequestFrom', () => {
    it.each([
        [RESET_IP_HOURLY_CAP, true],
        [RESET_IP_HOURLY_CAP + 1, false],
    ])('with %i requests in the last hour answers %s', async (count, allowed) => {
        db.passwordResetAttempt.count.mockResolvedValue(count);
        expect(await allowResetRequestFrom('203.0.113.7')).toBe(allowed);
        expect(db.passwordResetAttempt.create).toHaveBeenCalledWith({ data: { ipHash: sha256('203.0.113.7') } });
    });

    it.each([
        ['203.0.113.7', '203.0.113.7'],
        ['::ffff:203.0.113.7', '203.0.113.7'],
        ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2'],
        ['2001:0db8:1:2::1', '2001:db8:1:2'],
        ['2001:db8::1', '2001:db8:0:0'],
        ['::1', '0:0:0:0'],
    ])('groups %s as %s', (ip, key) => expect(clientKey(ip)).toBe(key));
});

describe('resetPassword', () => {
    it('sets the password, replaces the session token and spends every link of the account', async () => {
        db.passwordResetToken.findUnique.mockResolvedValue({ userId: 'u1' });
        expect(await resetPassword('raw', 'Secret1!')).toBe(true);
        expect(db.user.update).toHaveBeenCalledWith({
            where: { id: 'u1' },
            data: { passwordHash: 'new-hash', userAuthToken: expect.stringMatching(/^[0-9a-f]{64}$/) },
            select: { email: true },
        });
        expect(sendNotice).toHaveBeenCalledWith('Stored@example.com');
        expect(db.passwordResetToken.deleteMany).toHaveBeenLastCalledWith({ where: { userId: 'u1' } });
    });

    it('still succeeds when the notice cannot be sent', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        db.passwordResetToken.findUnique.mockResolvedValue({ userId: 'u1' });
        sendNotice.mockRejectedValue(new Error('mailgun down'));
        expect(await resetPassword('raw', 'Secret1!')).toBe(true);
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
        expect(sendNotice).not.toHaveBeenCalled();
        expect(db.user.update).not.toHaveBeenCalled();
    });
});
