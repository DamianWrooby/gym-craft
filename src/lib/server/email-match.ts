import { db } from '$lib/database';

/**
 * Prisma filter for "the same email address", ignoring case.
 *
 * Prisma turns an insensitive `equals` into ILIKE, where % and _ in the input are wildcards.
 */
export const sameEmail = (email: string) => ({
    equals: email.replace(/[\\%_]/g, '\\$&'),
    mode: 'insensitive' as const,
});

/** An address belongs to at most one verified account, although `User.email` is not unique. */
export async function isEmailVerifiedElsewhere(userId: string, email: string): Promise<boolean> {
    const other = await db.user.findFirst({
        where: { email: sameEmail(email), emailVerified: true, id: { not: userId } },
        select: { id: true },
    });
    return other !== null;
}
