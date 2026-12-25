import { describe, expect, it } from 'vitest';
import { DISPLAY_SIZES, nextDisplaySize } from './displaySize';

describe('phone display size', () => {
  it('cycles 100 → 90 → 80 → 70 → 100', () => {
    const seen = [100 as (typeof DISPLAY_SIZES)[number]];
    for (let i = 0; i < 4; i++) seen.push(nextDisplaySize(seen.at(-1)!));
    expect(seen).toEqual([100, 90, 80, 70, 100]);
  });
});
