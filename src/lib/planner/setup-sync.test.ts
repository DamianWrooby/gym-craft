import { describe, expect, it } from 'vitest';
import { needsSetupSync } from './setup-sync';

const now = new Date('2026-10-29T12:00:00Z');

describe('needsSetupSync', () => {
    it.each([
        ['a sync within three days', '2026-10-26T12:00:00Z', true, false],
        ['a sync older than three days', '2026-10-26T11:59:59Z', true, true],
        ['the reported 20-day gap', '2026-10-09T12:00:00Z', true, true],
        ['no sync yet', null, false, true],
        ['an unfinished first import', '2026-10-29T11:00:00Z', false, true],
    ])('%s', (_, lastSyncedAt, backfillComplete, expected) => {
        expect(needsSetupSync({ lastSyncedAt, backfillComplete }, now)).toBe(expected);
    });
});
