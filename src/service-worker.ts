/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

// Makes the installed app open fast and fail gracefully offline. SvelteKit registers this file itself.
// Pages and API responses are never cached: they hold one athlete's data, and a phone can be shared.
import { build, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE_PREFIX = 'gymcraft-';
const CACHE = `${CACHE_PREFIX}${version}`;
const OFFLINE_PAGE = '/offline.html';

// Content-hashed files, cached on first use. Videos are left out: they are large, and browsers read
// them with Range requests, which the Cache API cannot answer.
const assets = new Set(build.filter((path) => !path.endsWith('.mp4')));

sw.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE)
            .then((cache) => cache.addAll([OFFLINE_PAGE, '/icons/icon-192.png']))
            .then(() => sw.skipWaiting()),
    );
});

sw.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
                        .map((key) => caches.delete(key)),
                ),
            )
            .then(() => sw.clients.claim()),
    );
});

sw.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== sw.location.origin) return;

    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) ?? Response.error()));
    } else if (assets.has(url.pathname) || url.pathname === '/icons/icon-192.png') {
        event.respondWith(cacheFirst(request));
    }
});

async function cacheFirst(request: Request): Promise<Response> {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    // A full cache must not break the page, so a failed write is ignored.
    if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
    return response;
}
