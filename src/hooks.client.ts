import type { HandleClientError } from '@sveltejs/kit';
import { defineCustomClientStrategy } from '$lib/paraglide/runtime';
import { marketingLocale } from '$lib/i18n/marketing-locale';
import { captureInstallPrompt } from '$lib/pwa/install';
import { isNetworkError } from '$lib/pwa/offline';

captureInstallPrompt();

// Prerendered marketing pages carry their locale in the URL, not in the cookie (ADR 0028).
defineCustomClientStrategy('custom-marketing', {
    getLocale: () => marketingLocale(window.location.pathname),
    setLocale: () => undefined,
});

export const handleError: HandleClientError = ({ error, message }) => {
    // Runs for failed preloads too, so it only marks the error; the root error page acts on it.
    if (isNetworkError(error)) return { message, unreachable: true };
    console.error(error);
};
