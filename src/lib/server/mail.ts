import { m } from '$lib/paraglide/messages.js';
import nodemailer from 'nodemailer';
import mg from 'nodemailer-mailgun-transport';
import { SECRET_MAILGUN_API_KEY, SECRET_MAILGUN_DOMAIN } from '$env/static/private';
import { appConfig } from '@/constants/app.constants';
import { generateEmailTemplate } from '$lib/utils/email-verification';
import { generatePasswordChangedEmail, generatePasswordResetEmail } from '$lib/utils/password-reset-email';
import { PUBLIC_APP_ENV } from '$env/static/public';
import { error } from '@sveltejs/kit';
import { db } from '$lib/database';
import crypto from 'crypto';
import bcrypt from 'bcrypt';

const auth = {
    auth: {
        api_key: SECRET_MAILGUN_API_KEY,
        domain: SECRET_MAILGUN_DOMAIN,
    },
    host: 'api.eu.mailgun.net',
};

const transporter = nodemailer.createTransport(mg(auth));

export async function sendVerificationToken(userId: string, email: string) {
    try {
        // Verify email
        await verifyEmail(userId, email);

        // Generate a secure random token
        const token = crypto.randomBytes(32).toString('hex');

        // Hash the token using bcrypt
        const tokenHash = await bcrypt.hash(token, 10);

        // Set the expiration date, e.g., 1 hour from now
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

        // Save the token in the database
        const verificationToken = await db.verificationToken.create({
            data: {
                userId: userId,
                tokenHash: tokenHash,
                expiresAt: expiresAt,
            },
        });

        // Send the raw token to the user (not the hash)
        await sendVerificationEmail(email, userId, token);

        return verificationToken;
    } catch (err) {
        if (err) error(500, 'Verification email could not be sent');
    }
}

const sendVerificationEmail = async (email: string, userId: string, token: string) => {
    const html = generateEmailTemplate(appBaseUrl(), userId, token);

    await sendMail(email, m.email_verify_subject(), html);
};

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

const verifyEmail = async (userId: string, email: string) => {
    try {
        const user = await db.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true },
        });
        if (!user) error(404, 'User not found');
        if (user.email !== email) error(500, 'Email mismatch');
    } catch (err) {
        error(500, 'Database error');
    }
};
