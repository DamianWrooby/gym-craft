import { redirect } from '@sveltejs/kit';
import { RESET_COOKIE, RESET_COOKIE_PATH, RESET_TOKEN_TTL_MS } from '$lib/server/password-reset';
import { isProduction } from '$lib/utils/environment';
import type { RequestHandler } from './$types';

// The emailed link lands here. Moving the token to a cookie keeps it out of the page URL, which
// Google Analytics and the browser history would otherwise record. Nothing is spent on this GET,
// so mail scanners that open links do no harm.
export const GET: RequestHandler = ({ params, cookies }) => {
    cookies.set(RESET_COOKIE, params.token, {
        path: RESET_COOKIE_PATH,
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction(),
        maxAge: RESET_TOKEN_TTL_MS / 1000,
    });
    redirect(303, RESET_COOKIE_PATH);
};
