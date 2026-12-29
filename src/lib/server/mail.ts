import { m } from '$lib/paraglide/messages.js';
import nodemailer from 'nodemailer';
import mg from 'nodemailer-mailgun-transport';
import { SECRET_MAILGUN_API_KEY, SECRET_MAILGUN_DOMAIN } from '$env/static/private';
import { appConfig } from '@/constants/app.constants';
import { generateAccountExistsEmail, generateEmailTemplate } from '$lib/utils/email-verification';
import { generatePasswordChangedEmail, generatePasswordResetEmail } from '$lib/utils/password-reset-email';
import { PUBLIC_APP_ENV } from '$env/static/public';
import { error } from '@sveltejs/kit';

const auth = {
    auth: {
        api_key: SECRET_MAILGUN_API_KEY,
        domain: SECRET_MAILGUN_DOMAIN,
    },
    host: 'api.eu.mailgun.net',
};

const transporter = nodemailer.createTransport(mg(auth));

export async function sendVerificationEmail(email: string, userId: string, token: string): Promise<void> {
    const html = generateEmailTemplate(appBaseUrl(), userId, token);

    await sendMail(email, m.email_verify_subject(), html);
}

export async function sendAccountExistsEmail(email: string): Promise<void> {
    await sendMail(email, m.email_account_exists_subject(), generateAccountExistsEmail(appBaseUrl()));
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<void> {
    await sendMail(email, m.email_reset_subject(), generatePasswordResetEmail(appBaseUrl(), token));
}

export async function sendPasswordChangedEmail(email: string): Promise<void> {
    await sendMail(email, m.email_password_changed_subject(), generatePasswordChangedEmail(appBaseUrl()));
}

const appBaseUrl = () => (PUBLIC_APP_ENV === 'development' ? appConfig.baseAppUrlDEV : appConfig.baseAppUrlPROD);

const sendMail = (to: string, subject: string, content: string) =>
    new Promise<void>((resolve, reject) => {
        transporter.sendMail(
            {
                from: 'GymCraft <no-reply@gymcraft.damianwroblewski.com>',
                to,
                subject,
                html: content,
            },
            (err) => {
                if (err) {
                    reject(error(400, 'Mail provider error'));
                } else {
                    resolve();
                }
            },
        );
    });
