import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { to } from 'await-to-js';
import { db } from '$lib/database';
import { sendPasswordResetEmail } from '$lib/server/mail';
import { hashSessionToken } from '$lib/server/session-token';

/** Holds the token between the emailed link and the form, so it never stays in the page URL. */
export const RESET_COOKIE = 'passwordReset';
export const RESET_COOKIE_PATH = '/app/reset-password';

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** One email per account in this window, so the form cannot flood someone's inbox. */
export const RESET_RESEND_COOLDOWN_MS = 2 * 60 * 1000;

const hashResetToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Emails a reset link to every account with this address (`User.email` is not unique).
 *
 * Returns nothing and only logs a failed send: the caller must answer the same way whether or not
 * an account exists.
 */
export async function requestPasswordReset(email: string): Promise<void> {
    const users = await db.user.findMany({
        // Prisma turns an insensitive `equals` into ILIKE, where % and _ in the input are wildcards.
        where: { email: { equals: email.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } },
        select: { id: true, email: true },
    });

    await Promise.all(users.map(sendResetLink));
}

async function sendResetLink(user: { id: string; email: string }): Promise<void> {
    const now = Date.now();
    const recent = await db.passwordResetToken.findFirst({
        where: { userId: user.id, createdAt: { gt: new Date(now - RESET_RESEND_COOLDOWN_MS) } },
        select: { id: true },
    });
    if (recent) return;

    // Earlier links stay valid until they expire: otherwise a stranger could keep cancelling them.
    await db.passwordResetToken.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date(now) } } });

    const token = crypto.randomBytes(32).toString('hex');
    const { id } = await db.passwordResetToken.create({
        data: { userId: user.id, tokenHash: hashResetToken(token), expiresAt: new Date(now + RESET_TOKEN_TTL_MS) },
        select: { id: true },
    });

    const [mailError] = await to(sendPasswordResetEmail(user.email, token));
    if (mailError) {
        console.error('Password reset email could not be sent', mailError);
        // Without this the cooldown would block the retry of an email that never went out.
        await db.passwordResetToken.deleteMany({ where: { id } });
    }
}

/** The username a reset link belongs to, or null when the link is unknown, used or expired. */
export async function getPasswordResetUsername(token: string): Promise<string | null> {
    const row = await db.passwordResetToken.findUnique({
        where: { tokenHash: hashResetToken(token), expiresAt: { gt: new Date() } },
        select: { User: { select: { username: true } } },
    });
    return row?.User.username ?? null;
}

/** Sets the password, signs the account out everywhere and spends all its links. False if the link is not valid. */
export async function resetPassword(token: string, password: string): Promise<boolean> {
    const tokenHash = hashResetToken(token);
    const row = await db.passwordResetToken.findUnique({
        where: { tokenHash, expiresAt: { gt: new Date() } },
        select: { userId: true },
    });
    if (!row) return false;

    const passwordHash = await bcrypt.hash(password, 12);

    return db.$transaction(async (tx) => {
        // The delete decides who wins when the same link is submitted twice at once.
        const { count } = await tx.passwordResetToken.deleteMany({ where: { tokenHash } });
        if (count === 0) return false;

        await tx.user.update({
            where: { id: row.userId },
            data: { passwordHash, userAuthToken: hashSessionToken(crypto.randomUUID()) },
        });
        await tx.passwordResetToken.deleteMany({ where: { userId: row.userId } });
        return true;
    });
}
