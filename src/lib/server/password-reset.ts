import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { to } from 'await-to-js';
import { db } from '$lib/database';
import { sendPasswordChangedEmail, sendPasswordResetEmail } from '$lib/server/mail';
import { hashSessionToken } from '$lib/server/session-token';

/** Holds the token between the emailed link and the form, so it never stays in the page URL. */
export const RESET_COOKIE = 'passwordReset';
export const RESET_COOKIE_PATH = '/app/reset-password';

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** One email per account in this window, so the form cannot flood someone's inbox. */
export const RESET_RESEND_COOLDOWN_MS = 2 * 60 * 1000;
export const RESET_DAILY_CAP = 10;
export const RESET_IP_HOURLY_CAP = 10;

/** Every request takes at least this long, so the time does not show whether an email went out. */
export const RESET_MIN_RESPONSE_MS = 5000;
/** Leaves room for the queries below the minimum response time. */
export const RESET_MAIL_TIMEOUT_MS = 3000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const hashResetToken = sha256;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resolves false when the provider is too slow. The email may still arrive in that case. */
async function sentInTime(send: Promise<void>): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), RESET_MAIL_TIMEOUT_MS);
    });
    try {
        return await Promise.race([send.then(() => true), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/** One key per client: an IPv6 client owns a whole /64, so its last four groups are dropped. */
export function clientKey(ip: string): string {
    if (!ip.includes(':')) return ip;
    if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);

    const [head, tail] = ip.split('::').map((part) => (part ? part.split(':') : []));
    const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
    return groups
        .slice(0, 4)
        .map((group) => parseInt(group, 16).toString(16))
        .join(':');
}

/** Counts this request against its IP address. False once the address is over the hourly cap. */
export async function allowResetRequestFrom(ip: string): Promise<boolean> {
    const ipHash = sha256(clientKey(ip));
    const since = new Date(Date.now() - HOUR_MS);

    await db.passwordResetAttempt.deleteMany({ where: { createdAt: { lte: since } } });
    // Written before the count, so that parallel requests see each other.
    await db.passwordResetAttempt.create({ data: { ipHash } });
    const attempts = await db.passwordResetAttempt.count({ where: { ipHash, createdAt: { gt: since } } });
    return attempts <= RESET_IP_HOURLY_CAP;
}

/**
 * Emails a reset link to every account that verified this address (`User.email` is not unique).
 * An unverified address may be a typo, and its real owner must not get the account.
 *
 * Returns nothing, only logs a failure and takes a minimum time: the caller must answer the same
 * way whether or not an account exists.
 */
export async function requestPasswordReset(email: string): Promise<void> {
    await Promise.all([sendResetLinks(email), sleep(RESET_MIN_RESPONSE_MS)]);
}

async function sendResetLinks(email: string): Promise<void> {
    const users = await db.user.findMany({
        // Prisma turns an insensitive `equals` into ILIKE, where % and _ in the input are wildcards.
        where: {
            email: { equals: email.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' },
            emailVerified: true,
        },
        select: { id: true, email: true },
    });

    await Promise.all(
        users.map(async (user) => {
            const [err] = await to(sendResetLink(user));
            if (err) console.error('Password reset link could not be sent', err);
        }),
    );
}

async function sendResetLink(user: { id: string; email: string }): Promise<void> {
    const token = crypto.randomBytes(32).toString('hex');
    const id = await createResetToken(user.id, token);
    if (!id) return;

    const [mailError, sent] = await to(sentInTime(sendPasswordResetEmail(user.email, token)));
    if (mailError) {
        console.error('Password reset email could not be sent', mailError);
        // Without this the cooldown would block the retry of an email that never went out.
        await db.passwordResetToken.deleteMany({ where: { id } });
    } else if (!sent) {
        // The token stays: the email may still arrive, and its link must work.
        console.error('Password reset email timed out');
    }
}

/** Stores the token and returns its row id, or null when the account has had enough emails for now. */
function createResetToken(userId: string, token: string): Promise<string | null> {
    return db.$transaction(async (tx) => {
        // Parallel requests for one account wait here, so each sees the token of the one before.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

        const now = Date.now();
        const dayAgo = new Date(now - DAY_MS);
        const recent = await tx.passwordResetToken.findMany({
            where: { userId, createdAt: { gt: dayAgo } },
            select: { createdAt: true },
        });
        const coolingDown = recent.some(({ createdAt }) => createdAt.getTime() > now - RESET_RESEND_COOLDOWN_MS);
        if (coolingDown || recent.length >= RESET_DAILY_CAP) return null;

        // Earlier links stay valid until they expire: otherwise a stranger could keep cancelling them.
        // Expired rows stay for a day because the daily cap counts them.
        await tx.passwordResetToken.deleteMany({ where: { userId, createdAt: { lte: dayAgo } } });

        const { id } = await tx.passwordResetToken.create({
            data: {
                userId,
                tokenHash: hashResetToken(token),
                createdAt: new Date(now),
                expiresAt: new Date(now + RESET_TOKEN_TTL_MS),
            },
            select: { id: true },
        });
        return id;
    });
}

/** The username a reset link belongs to, or null when the link is unknown, used or expired. */
export async function getPasswordResetUsername(token: string): Promise<string | null> {
    const row = await db.passwordResetToken.findUnique({
        where: { tokenHash: hashResetToken(token), expiresAt: { gt: new Date() } },
        select: { User: { select: { username: true } } },
    });
    return row?.User.username ?? null;
}

/**
 * Sets the password, signs the account out everywhere, spends all its links and tells the owner by
 * email. False if the link is not valid.
 */
export async function resetPassword(token: string, password: string): Promise<boolean> {
    const tokenHash = hashResetToken(token);
    const row = await db.passwordResetToken.findUnique({
        where: { tokenHash, expiresAt: { gt: new Date() } },
        select: { userId: true },
    });
    if (!row) return false;

    const passwordHash = await bcrypt.hash(password, 12);

    const email = await db.$transaction(async (tx) => {
        // The delete decides who wins when the same link is submitted twice at once.
        const { count } = await tx.passwordResetToken.deleteMany({ where: { tokenHash } });
        if (count === 0) return null;

        const user = await tx.user.update({
            where: { id: row.userId },
            data: { passwordHash, userAuthToken: hashSessionToken(crypto.randomUUID()) },
            select: { email: true },
        });
        await tx.passwordResetToken.deleteMany({ where: { userId: row.userId } });
        return user.email;
    });
    if (email === null) return false;

    // The password is already changed, so a failed notice must not look like a failed reset.
    const [mailError, sent] = await to(sentInTime(sendPasswordChangedEmail(email)));
    if (mailError || !sent) console.error('Password change notice could not be sent', mailError ?? 'timeout');
    return true;
}
