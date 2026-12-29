import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { to } from 'await-to-js';
import { db } from '$lib/database';
import { isEmailVerifiedElsewhere } from '$lib/server/email-match';
import { sendAccountExistsEmail, sendVerificationEmail } from '$lib/server/mail';

const VERIFICATION_TOKEN_TTL_MS = 60 * 60 * 1000;
export const VERIFICATION_RESEND_COOLDOWN_MS = 2 * 60 * 1000;
export const VERIFICATION_DAILY_CAP = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `limited` means the account had an email moments ago, or used up its emails for today. */
export type VerificationResult = 'sent' | 'limited';

/**
 * Emails an activation link. Throws when the email cannot be sent.
 *
 * If another account already verified this address, its owner gets a notice without a link. The
 * result is the same in both cases, so whoever signs up does not learn that the address is in use.
 */
export async function sendVerification(user: { id: string; email: string }): Promise<VerificationResult> {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenId = await createVerificationToken(user.id, await bcrypt.hash(token, 10));
    if (!tokenId) return 'limited';

    const taken = await isEmailVerifiedElsewhere(user.id, user.email);
    const [mailError] = await to(
        taken ? sendAccountExistsEmail(user.email) : sendVerificationEmail(user.email, user.id, token),
    );
    if (mailError) {
        // Without this the cooldown would block the retry of an email that never went out.
        await db.verificationToken.deleteMany({ where: { id: tokenId } });
        throw mailError;
    }
    return 'sent';
}

/** Replaces the earlier links and returns the new row id, or null when the account is over a limit. */
function createVerificationToken(userId: string, tokenHash: string): Promise<string | null> {
    return db.$transaction(async (tx) => {
        // Parallel requests for one account wait here, so each sees the token of the one before.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

        const now = Date.now();
        const recent = await tx.verificationToken.findMany({
            where: { userId, createdAt: { gt: new Date(now - DAY_MS) } },
            select: { createdAt: true },
        });
        const coolingDown = recent.some(({ createdAt }) => createdAt.getTime() > now - VERIFICATION_RESEND_COOLDOWN_MS);
        if (coolingDown || recent.length >= VERIFICATION_DAILY_CAP) return null;

        await tx.verificationToken.updateMany({
            where: { userId, isUsed: false },
            data: { isUsed: true, usedAt: new Date(now) },
        });
        const { id } = await tx.verificationToken.create({
            data: {
                userId,
                tokenHash,
                createdAt: new Date(now),
                expiresAt: new Date(now + VERIFICATION_TOKEN_TTL_MS),
            },
            select: { id: true },
        });
        return id;
    });
}
