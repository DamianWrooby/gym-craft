import { writable } from 'svelte/store';

/** Chromium's install event; not in TypeScript's DOM types because no standard defines it. */
export interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** The browser's install prompt, once it offers one; null before that and after it was used. */
export const installPrompt = writable<BeforeInstallPromptEvent | null>(null);

/** Called from hooks.client.ts: browsers fire the event once per page load, often before any page mounts. */
export function captureInstallPrompt(): void {
    window.addEventListener('beforeinstallprompt', (event) => installPrompt.set(event as BeforeInstallPromptEvent));
    window.addEventListener('appinstalled', () => installPrompt.set(null));
}

export function isInstalled(): boolean {
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
}

/** iOS has no install prompt, so the athlete adds the app from the Share menu. */
export function isIos(): boolean {
    // iPadOS reports itself as a Mac; only the touch screen tells them apart.
    return (
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    );
}
