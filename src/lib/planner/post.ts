export interface PostResult {
    ok: boolean;
    json: Record<string, unknown> | null;
    /** The request never reached the server. A reload would fail too, and SvelteKit would show its error page. */
    offline: boolean;
}

/** A failed client call; `offline` as in {@link PostResult}. */
export type ClientError = { error: string; offline: boolean };

/** Posts JSON to the app. A network error is a failed result, never an exception. */
export async function post(url: string, body?: unknown): Promise<PostResult> {
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    if (!response) return { ok: false, json: null, offline: true };
    return { ok: response.ok, json: await response.json().catch(() => null), offline: false };
}

/** The server's own message, or `fallback` when it sent none. */
export const failure = ({ json, offline }: PostResult, fallback: string): ClientError => ({
    error: typeof json?.message === 'string' ? json.message : fallback,
    offline,
});
