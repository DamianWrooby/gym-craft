import { fail, redirect } from '@sveltejs/kit';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { isProduction } from '$lib/utils/environment';
import type { Action, Actions } from '../$types';
import { isString } from '$lib/utils/form-validation';

import { db } from '$lib/database';
import { sendVerification } from '$lib/server/email-verification';
import { to } from 'await-to-js';
import { hashSessionToken } from '$lib/server/session-token';

/** The account these form fields log in to, or the failure to answer with. */
async function checkCredentials(request: Request) {
    const data = await request.formData();
    const username = data.get('username');
    const password = data.get('password');

    if (!isString(username) || !isString(password)) return { failure: fail(400, { invalid: true }) };

    const user = await db.user.findUnique({
        where: { username },
        select: { id: true, username: true, email: true, emailVerified: true, passwordHash: true },
    });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
        return { failure: fail(400, { credentials: true }) };
    }
    return { user };
}

const login: Action = async ({ cookies, request }) => {
    const { user, failure } = await checkCredentials(request);
    if (failure) return failure;

    // Only after the password check, so a stranger cannot learn the state of an account.
    if (!user.emailVerified) return fail(403, { unverified: true });

    const rawToken = crypto.randomUUID();
    const hashedToken = hashSessionToken(rawToken);

    await db.user.update({
        where: { username: user.username },
        data: { userAuthToken: hashedToken },
    });

    cookies.set('session', rawToken, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction(),
        maxAge: 60 * 60 * 24 * 30,
    });

    redirect(302, '/app');
};

/** Nobody can log in to ask for a new link, so the login form asks with the same credentials. */
const resend: Action = async ({ request }) => {
    const { user, failure } = await checkCredentials(request);
    if (failure) return failure;
    if (user.emailVerified) return { alreadyVerified: true };

    const [err, result] = await to(sendVerification(user));
    if (err) {
        console.error('Verification email could not be sent', err);
        return fail(502, { unverified: true, resendFailed: true });
    }
    if (result === 'limited') return fail(429, { unverified: true, resendLimited: true });
    return { resent: true };
};

export const actions: Actions = { login, resend };
