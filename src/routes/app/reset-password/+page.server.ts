import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { RESET_COOKIE, RESET_COOKIE_PATH, getPasswordResetUsername, resetPassword } from '$lib/server/password-reset';
import { validatePasswordComplexity } from '$lib/utils/form-validation';

export const load: PageServerLoad = async ({ cookies }) => {
    const token = cookies.get(RESET_COOKIE);
    return { username: token ? await getPasswordResetUsername(token) : null };
};

export const actions: Actions = {
    default: async ({ request, cookies }) => {
        const data = await request.formData();
        const password = data.get('password');

        if (typeof password !== 'string' || !validatePasswordComplexity(password)) {
            return fail(400, { passwordComplexity: true });
        }
        if (password !== data.get('confirmPassword')) return fail(400, { passwordsExact: true });

        const token = cookies.get(RESET_COOKIE);
        const changed = token ? await resetPassword(token, password) : false;
        cookies.delete(RESET_COOKIE, { path: RESET_COOKIE_PATH });
        if (!changed) return fail(400, { linkInvalid: true });

        redirect(303, '/app/login');
    },
};
