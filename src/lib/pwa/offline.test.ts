import { describe, expect, it } from 'vitest';
import { isNetworkError } from './offline';

describe('isNetworkError', () => {
    it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.'])(
        'recognises the browser message "%s"',
        (message) => expect(isNetworkError(new TypeError(message))).toBe(true),
    );

    it('leaves real bugs to the error page', () => {
        expect(isNetworkError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
        expect(isNetworkError(new Error('Failed to fetch'))).toBe(false);
        expect(isNetworkError(undefined)).toBe(false);
    });
});
