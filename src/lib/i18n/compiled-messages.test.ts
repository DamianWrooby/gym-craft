import { expect, it } from 'vitest';
import en from '../../../messages/en.json';
import pl from '../../../messages/pl.json';
import { m } from '$lib/paraglide/messages.js';

const keysOf = (messages: object) =>
    Object.keys(messages)
        .filter((key) => key !== '$schema')
        .sort();

it('compiles every text, in both languages', () => {
    const keys = keysOf(en);
    expect(keysOf(pl)).toEqual(keys);
    expect(keys.filter((key) => !(key in m))).toEqual([]);
});
