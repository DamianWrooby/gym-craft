import { describe, expect, it } from 'vitest';
import { generatePasswordChangedEmail, generatePasswordResetEmail } from './password-reset-email';

describe('generatePasswordResetEmail', () => {
    it('links to the reset page with the token', () => {
        const html = generatePasswordResetEmail('https://example.com/app', 'abc');
        expect(html).toContain('href="https://example.com/app/reset-password/abc"');
    });
});

describe('generatePasswordChangedEmail', () => {
    it('links to the form that starts a new reset', () => {
        expect(generatePasswordChangedEmail('https://example.com/app')).toContain(
            'href="https://example.com/app/forgot-password"',
        );
    });
});
