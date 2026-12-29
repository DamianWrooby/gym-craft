import { expect, it } from 'vitest';

it('gives frames the time of performance.now(), so transitions end on time', async () => {
    const before = performance.now();
    const frame = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    expect(frame).toBeGreaterThanOrEqual(before);
    expect(frame).toBeLessThanOrEqual(performance.now());
});
