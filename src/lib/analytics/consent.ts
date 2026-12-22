// Google Analytics runs only after the visitor accepts it. No answer counts as no.
// The answer lives in its own cookie: the older `cookiesConsentAccepted` covered session cookies only.
import { eraseCookie, getCookie, setCookie } from '$lib/utils/cookies';

export type AnalyticsConsent = 'granted' | 'denied';

export const ANALYTICS_CONSENT_COOKIE = 'analyticsConsent';
const CONSENT_DAYS = 180;

const MEASUREMENT_ID = 'G-Y1QGJKBJ0E';
const SCRIPT_ID = 'google-analytics';

type AnalyticsWindow = Window & { dataLayer?: unknown[]; [disableFlag: `ga-disable-${string}`]: boolean };

/** The visitor's answer, or null when they have not given one. */
export function readAnalyticsConsent(): AnalyticsConsent | null {
    const value = getCookie(ANALYTICS_CONSENT_COOKIE);
    return value === 'granted' || value === 'denied' ? value : null;
}

export function saveAnalyticsConsent(consent: AnalyticsConsent): void {
    setCookie(ANALYTICS_CONSENT_COOKIE, consent, CONSENT_DAYS);
    applyAnalyticsConsent(consent);
}

/** Starts analytics when granted; otherwise stops it and removes the cookies it left. */
export function applyAnalyticsConsent(consent: AnalyticsConsent | null): void {
    const analyticsWindow = window as unknown as AnalyticsWindow;
    // Google's own opt-out flag: a script that already loaded sends nothing while it is true.
    analyticsWindow[`ga-disable-${MEASUREMENT_ID}`] = consent !== 'granted';
    if (consent === 'granted') loadAnalytics(analyticsWindow);
    else eraseAnalyticsCookies();
}

function loadAnalytics(analyticsWindow: AnalyticsWindow): void {
    if (document.getElementById(SCRIPT_ID)) return;

    const dataLayer = (analyticsWindow.dataLayer ??= []);
    // gtag.js reads only `arguments` objects from the queue, not arrays.
    const gtag: (...args: unknown[]) => void = function () {
        // eslint-disable-next-line prefer-rest-params
        dataLayer.push(arguments);
    };
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID);

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.appendChild(script);
}

function eraseAnalyticsCookies(): void {
    const names = document.cookie
        .split(';')
        .map((cookie) => cookie.split('=')[0].trim())
        .filter((name) => name === '_ga' || name.startsWith('_ga_'));
    // Analytics sets its cookies on the widest domain it can, so try the host and each parent.
    const labels = window.location.hostname.split('.');
    const domains = labels.map((_, i) => labels.slice(i).join('.'));
    for (const name of names) {
        eraseCookie(name);
        for (const domain of domains) eraseCookie(name, domain);
    }
}
