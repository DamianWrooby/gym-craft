import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import InstallApp from './InstallApp.svelte';
import { installPrompt, type BeforeInstallPromptEvent } from '$lib/pwa/install';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';

const fakePrompt = () => ({ prompt: vi.fn().mockResolvedValue(undefined) }) as unknown as BeforeInstallPromptEvent;

describe('InstallApp', () => {
    afterEach(() => {
        cleanup();
        installPrompt.set(null);
        vi.restoreAllMocks();
    });

    it('shows nothing where the browser cannot install the app', async () => {
        render(InstallApp);
        await tick();
        expect(screen.queryByRole('heading')).toBeNull();
    });

    it('opens the browser prompt once, then hides', async () => {
        const event = fakePrompt();
        installPrompt.set(event);
        render(InstallApp);
        await fireEvent.click(await screen.findByRole('button'));
        expect(event.prompt).toHaveBeenCalledOnce();
        await waitFor(() => expect(screen.queryByRole('button')).toBeNull());
    });

    it('explains the Share menu on iOS, which has no prompt', async () => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
        render(InstallApp);
        expect(await screen.findAllByRole('listitem')).toHaveLength(2);
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('shows nothing inside the installed app', async () => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
        render(InstallApp);
        await tick();
        expect(screen.queryByRole('heading')).toBeNull();
    });
});
