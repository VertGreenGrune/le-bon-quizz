import { describe, expect, it } from 'vitest';
import { AUTO_SUBMIT_BEFORE_MS, autoSubmitDelay } from './autoSubmit';

describe('autoSubmitDelay', () => {
  it('fires just before the end of the time', () => {
    expect(autoSubmitDelay(10_000, 1_000, false, true)).toBe(9_000 - AUTO_SUBMIT_BEFORE_MS);
    expect(autoSubmitDelay(1_500, 1_000, false, true)).toBe(0);
  });

  it('waits for nothing without a deadline, while frozen or with nothing to send', () => {
    expect(autoSubmitDelay(null, 0, false, true)).toBeNull();
    expect(autoSubmitDelay(10_000, 0, true, true)).toBeNull();
    expect(autoSubmitDelay(10_000, 0, false, false)).toBeNull();
  });
});
