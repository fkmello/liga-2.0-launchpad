import { describe, expect, it } from 'vitest';
import { getInitialRound } from '@/utils/roundNavigation';

describe('getInitialRound', () => {
  it('opens the final round when the market status indicates the season is over', () => {
    expect(getInitialRound(1, 6)).toBe(38);
    expect(getInitialRound(38, 6)).toBe(38);
  });

  it('uses the current round while the season is not finished', () => {
    expect(getInitialRound(12, 2)).toBe(12);
    expect(getInitialRound(38, 2)).toBe(38);
  });

  it('falls back to round 1 when no current round is available', () => {
    expect(getInitialRound(undefined, undefined)).toBe(1);
  });

  it('keeps the round within the valid range', () => {
    expect(getInitialRound(0, 2)).toBe(1);
    expect(getInitialRound(45, 2)).toBe(38);
  });
});
