import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { allowResetRequestFrom, requestPasswordReset } from '$lib/server/password-reset';
import { isValidEmailFormat } from '$lib/utils/form-validation';

export const actions: Actions = {
    default: async ({ request, getClientAddress }) => {
        const email = (await request.formData()).get('email');
        const address = typeof email === 'string' ? email.trim() : '';
        if (!isValidEmailFormat(address)) return fail(400, { emailInvalid: true });

        if (!(await allowResetRequestFrom(getClientAddress()))) return fail(429, { tooManyRequests: true });

        await requestPasswordReset(address);
        // Same answer whether or not the account exists.
        return { sent: true };
    },
};
