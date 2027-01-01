/**
 * True when a page could not load because the server was unreachable. `navigator.onLine` is not enough:
 * it stays true on a network without internet. Browsers give no error code, only these messages.
 */
export function isNetworkError(error: unknown): boolean {
    return (
        error instanceof TypeError &&
        // Chromium, Safari, Firefox.
        /^(Failed to fetch|Load failed|NetworkError when attempting to fetch)/.test(error.message)
    );
}
