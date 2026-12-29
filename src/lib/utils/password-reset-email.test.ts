import { describe, expect, it } from 'vitest';
import { generatePasswordResetEmail } from './password-reset-email';

describe('generatePasswordResetEmail', () => {
    it('links to the reset page with the token', () => {
        const html = generatePasswordResetEmail('https://example.com/app', 'abc');
        expect(html).toContain('href="https://example.com/app/reset-password/abc"');
    });
});
