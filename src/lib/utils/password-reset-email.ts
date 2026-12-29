import { m } from '$lib/paraglide/messages.js';

// The username is left out: anyone can sign up with someone else's address, so a crafted username
// would let them write text into an email we send. The reset page shows it instead.
export function generatePasswordResetEmail(baseUrl: string, token: string): string {
    return `<p>${m.email_reset_intro()}</p>
<p>${m.email_reset_click()}</p>
<p><a href="${baseUrl}/reset-password/${token}">${m.email_reset_link()}</a></p>
<p>${m.email_reset_ignore()}</p>`;
}
