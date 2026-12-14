import { describe, expect, it } from 'vitest';
import {
  getKolkataDayFraction,
  kolkataDayFraction,
  kolkataMinutesOfDay,
  KOLKATA_UTC_OFFSET_MINUTES,
  MINUTES_PER_DAY,
} from '../src/lib/timeOfDay';

/**
 * Kolkata is UTC+05:30 year-round, so the conversion is arithmetic rather than
 * a timezone database lookup. These pin the mapping and the midnight wrap that
 * the sky sampler relies on.
 */

describe('Kolkata time of day', () => {
  it('maps UTC midnight to 05:30 IST', () => {
    const date = new Date('2026-01-01T00:00:00Z');
    expect(KOLKATA_UTC_OFFSET_MINUTES).toBe(330);
    expect(kolkataMinutesOfDay(date)).toBeCloseTo(5.5 * 60, 6);
    expect(kolkataDayFraction(date)).toBeCloseTo(5.5 / 24, 6);
  });

  it('maps 18:30 UTC to Kolkata midnight and wraps to 0', () => {
    const date = new Date('2026-01-01T18:30:00Z');
    expect(kolkataMinutesOfDay(date)).toBeCloseTo(0, 6);
    expect(kolkataDayFraction(date)).toBeCloseTo(0, 6);
  });

  it('maps Kolkata noon to a 0.5 day fraction', () => {
    const date = new Date('2026-01-01T06:30:00Z');
    expect(kolkataDayFraction(date)).toBeCloseTo(0.5, 6);
  });

  it('stays inside one day at the wrap boundary', () => {
    const date = new Date('2026-01-01T18:29:59Z');
    const minutes = kolkataMinutesOfDay(date);
    expect(minutes).toBeGreaterThan(0);
    expect(minutes).toBeLessThan(MINUTES_PER_DAY);
  });

  it('returns a cached fraction for the same minute', () => {
    const a = new Date('2026-01-01T06:30:00Z');
    const b = new Date('2026-01-01T06:30:45Z');
    expect(getKolkataDayFraction(a)).toBe(getKolkataDayFraction(b));
  });
});
