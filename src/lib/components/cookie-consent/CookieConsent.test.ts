import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { cookieBannerOpened } from '@/stores';
import { ANALYTICS_CONSENT_COOKIE, readAnalyticsConsent } from '$lib/analytics/consent';
import { eraseCookie, setCookie } from '$lib/utils/cookies';
import SiteFooter from '$lib/components/site-footer/SiteFooter.svelte';
import CookieConsent from './CookieConsent.svelte';

const scripts = () => document.querySelectorAll('script[src*="googletagmanager.com"]');
const accept = () => screen.findByRole('button', { name: 'Accept analytics' });
const decline = () => screen.findByRole('button', { name: 'Decline' });

describe('CookieConsent', () => {
    beforeEach(() => {
        eraseCookie(ANALYTICS_CONSENT_COOKIE);
        scripts().forEach((script) => script.remove());
        cookieBannerOpened.set(false);
    });

    afterEach(cleanup);

    it('asks a new visitor and loads no analytics meanwhile', async () => {
        render(CookieConsent);
        expect(await accept()).toBeInTheDocument();
        expect(await decline()).toBeInTheDocument();
        expect(scripts()).toHaveLength(0);
    });

    it('loads analytics on accept and closes', async () => {
        render(CookieConsent);
        await fireEvent.click(await accept());
        expect(readAnalyticsConsent()).toBe('granted');
        expect(scripts()).toHaveLength(1);
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull());
    });

    it('keeps analytics off on decline', async () => {
        render(CookieConsent);
        await fireEvent.click(await decline());
        expect(readAnalyticsConsent()).toBe('denied');
        expect(scripts()).toHaveLength(0);
    });

    it('loads analytics without asking again after an earlier grant', async () => {
        setCookie(ANALYTICS_CONSENT_COOKIE, 'granted', 1);
        render(CookieConsent);
        expect(scripts()).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull();
    });

    it('can be reopened from the footer to change the answer', async () => {
        setCookie(ANALYTICS_CONSENT_COOKIE, 'granted', 1);
        render(CookieConsent);
        render(SiteFooter);
        await fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
        await fireEvent.click(await decline());
        expect(readAnalyticsConsent()).toBe('denied');
    });
});
