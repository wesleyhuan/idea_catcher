import { describe, expect, it } from 'vitest';
import { describeInZone, fromLocalInput, isValidTimeZone, toLocalInput, zonedWallTimeToUtc } from '@/lib/time';

describe('zonedWallTimeToUtc', () => {
  it('converts a Taipei wall time (UTC+8)', () => {
    expect(zonedWallTimeToUtc('2026-11-24T15:00', 'Asia/Taipei')?.toISOString()).toBe('2026-11-24T07:00:00.000Z');
  });

  it('crosses the date line when the offset does', () => {
    expect(zonedWallTimeToUtc('2026-11-24T03:00', 'Asia/Taipei')?.toISOString()).toBe('2026-11-23T19:00:00.000Z');
  });

  it('uses the offset in force on that date, across daylight saving', () => {
    // New York: UTC-4 in summer (EDT), UTC-5 in winter (EST).
    expect(zonedWallTimeToUtc('2026-07-01T09:00', 'America/New_York')?.toISOString()).toBe('2026-07-01T13:00:00.000Z');
    expect(zonedWallTimeToUtc('2026-12-01T09:00', 'America/New_York')?.toISOString()).toBe('2026-12-01T14:00:00.000Z');
  });

  it('resolves a time skipped by the spring-forward jump to just after it', () => {
    // 2026-03-08 02:30 never happens in New York: clocks go 01:59 → 03:00.
    expect(zonedWallTimeToUtc('2026-03-08T02:30', 'America/New_York')?.toISOString()).toBe('2026-03-08T07:30:00.000Z');
  });

  it('takes the first of a time that happens twice when clocks fall back', () => {
    // 2026-11-01 01:30 happens in EDT (05:30Z) and again in EST (06:30Z).
    expect(zonedWallTimeToUtc('2026-11-01T01:30', 'America/New_York')?.toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('rejects times that do not exist on any calendar', () => {
    expect(zonedWallTimeToUtc('2026-02-30T09:00', 'UTC')).toBeNull();
    expect(zonedWallTimeToUtc('2026-13-01T09:00', 'UTC')).toBeNull();
    expect(zonedWallTimeToUtc('2026-11-24T24:00', 'UTC')).toBeNull();
    expect(zonedWallTimeToUtc('tomorrow', 'UTC')).toBeNull();
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects others', () => {
    expect(isValidTimeZone('Asia/Taipei')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('describeInZone', () => {
  it('shows the weekday and wall time in that zone', () => {
    expect(describeInZone(new Date('2026-11-23T06:05:00Z'), 'Asia/Taipei')).toBe('Monday 2026-11-23 14:05');
  });
});

describe('datetime-local input values', () => {
  it('round-trip through the device time zone', () => {
    const iso = '2026-11-24T07:00:00.000Z';
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  });

  it('treat an empty input as no reminder', () => {
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
  });
});
