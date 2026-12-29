import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Both compile routes load this file: the Vite plugin and `npm run i18n:compile`.

// Paraglide only warns when a plugin is missing, then compiles an app without any texts. Stop instead.
const settings = JSON.parse(readFileSync(new URL('./settings.json', import.meta.url), 'utf8'));
// Module paths in the settings are relative to the folder that holds project.inlang.
const require = createRequire(new URL('../package.json', import.meta.url));
for (const path of settings.modules) {
    // A plugin from a URL changes without a lockfile change and fails without a network.
    if (!path.startsWith('./')) throw new Error(`Install the inlang plugin with npm, don't load it from ${path}`);
    if (!require(path).default?.key) throw new Error(`${path} is not an inlang plugin`);
}

export default {
    // Marketing: the URL prefix. Server: the hook's resolved locale (ADR 0028). Browser: the cookie
    // the hook mirrors it into.
    strategy: ['custom-marketing', 'custom-resolved', 'cookie', 'baseLocale'],
};
