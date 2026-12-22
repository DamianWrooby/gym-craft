import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eraseCookie, setCookie } from '$lib/utils/cookies';
import { ANALYTICS_CONSENT_COOKIE, applyAnalyticsConsent, readAnalyticsConsent, saveAnalyticsConsent } from './consent';

const DISABLE_FLAG = 'ga-disable-G-Y1QGJKBJ0E';
const scripts = () => document.querySelectorAll('script[src*="googletagmanager.com"]');
const globals = window as unknown as Record<string, unknown>;

function reset() {
    scripts().forEach((script) => script.remove());
    delete globals.dataLayer;
    delete globals[DISABLE_FLAG];
    for (const name of [ANALYTICS_CONSENT_COOKIE, 'cookiesConsentAccepted', '_ga', '_ga_Y1QGJKBJ0E', 'session'])
        eraseCookie(name);
}

describe('analytics consent', () => {
    beforeEach(reset);
    afterEach(reset);

    it('has no answer at first, and an old cookie-banner click is not one', () => {
        expect(readAnalyticsConsent()).toBeNull();
        setCookie('cookiesConsentAccepted', 'true', 100);
        expect(readAnalyticsConsent()).toBeNull();
    });

    it.each([null, 'denied'] as const)('loads nothing when the answer is %s', (consent) => {
        applyAnalyticsConsent(consent);
        expect(scripts()).toHaveLength(0);
        expect(globals.dataLayer).toBeUndefined();
        expect(globals[DISABLE_FLAG]).toBe(true);
    });

    it('stores a grant and loads analytics once', () => {
        saveAnalyticsConsent('granted');
        applyAnalyticsConsent('granted');
        expect(readAnalyticsConsent()).toBe('granted');
        expect(scripts()).toHaveLength(1);
        expect(globals[DISABLE_FLAG]).toBe(false);
        const queue = globals.dataLayer as IArguments[];
        expect(queue.map((entry) => entry[0])).toEqual(['js', 'config']);
        expect(Object.prototype.toString.call(queue[0])).toBe('[object Arguments]');
    });

    it('stops analytics and removes only its cookies when consent is withdrawn', () => {
        saveAnalyticsConsent('granted');
        setCookie('_ga', 'GA1.1.1', 1);
        setCookie('_ga_Y1QGJKBJ0E', 'GS1.1', 1);
        setCookie('session', 'abc', 1);
        saveAnalyticsConsent('denied');
        expect(readAnalyticsConsent()).toBe('denied');
        expect(globals[DISABLE_FLAG]).toBe(true);
        expect(document.cookie).not.toContain('_ga');
        expect(document.cookie).toContain('session=abc');
    });
});
