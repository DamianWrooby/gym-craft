import { expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock('$app/navigation', () => nav);
import { refreshPlan } from './refresh-plan';

const settle = () => new Promise((resolve) => setTimeout(resolve));

it('runs reloads one after another, and a failed one does not stop the next', async () => {
    const finish: ((error?: Error) => void)[] = [];
    nav.invalidate.mockImplementation(
        () => new Promise<void>((resolve, reject) => finish.push((e) => (e ? reject(e) : resolve()))),
    );
    const first = refreshPlan();
    const second = refreshPlan();
    await settle();
    expect(nav.invalidate).toHaveBeenCalledTimes(1);
    expect(nav.invalidate).toHaveBeenCalledWith('app:plan');

    finish[0](new Error('load failed'));
    await expect(first).rejects.toThrow('load failed');
    await settle();
    expect(nav.invalidate).toHaveBeenCalledTimes(2);
    finish[1]();
    await second;
});
