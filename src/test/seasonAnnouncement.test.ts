import { describe, expect, it } from 'vitest';
import { isFinalizedBrazilSeason } from '@/utils/seasonAnnouncement';

describe('isFinalizedBrazilSeason', () => {
  it('requires the Brasileirão league, round 38, and market status 6', () => {
    expect(isFinalizedBrazilSeason('brasileirao', 38, 6)).toBe(true);
  });

  it('does not trigger before the final round', () => {
    expect(isFinalizedBrazilSeason('brasileirao', 37, 6)).toBe(false);
  });

  it('does not trigger while the market is not finalized', () => {
    expect(isFinalizedBrazilSeason('brasileirao', 38, 2)).toBe(false);
  });

  it('does not affect other competitions', () => {
    expect(isFinalizedBrazilSeason('campeoes', 38, 6)).toBe(false);
    expect(isFinalizedBrazilSeason('copa_mundo', 38, 6)).toBe(false);
  });

  it('does not trigger without a resolved league or round', () => {
    expect(isFinalizedBrazilSeason(null, 38, 6)).toBe(false);
    expect(isFinalizedBrazilSeason('brasileirao', undefined, 6)).toBe(false);
  });
});
