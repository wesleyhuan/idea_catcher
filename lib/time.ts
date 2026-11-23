/**
 * Time-zone helpers built on the standard Intl API (no date library).
 *
 * The core problem: the AI reads "明天下午三點" and answers with a wall-clock
 * time ("2026-11-24T15:00") that only means something in the user's time
 * zone. To store it we need the instant (UTC) at which clocks in that zone
 * show that time. Intl can go the other way (instant → wall clock in a zone),
 * so `zonedWallTimeToUtc` guesses an instant and corrects it with the zone's
 * offset.
 */

/** "YYYY-MM-DDTHH:mm", the format of <input type="datetime-local"> and of the AI's answer. */
export const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false; // RangeError: invalid time zone
  }
}

type WallParts = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: string };

/** What a clock in `timeZone` shows at the instant `ms`. */
function wallParts(ms: number, timeZone: string): WallParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', weekday: 'long',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(ms);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    year: Number(get('year')), month: Number(get('month')), day: Number(get('day')),
    hour: Number(get('hour')), minute: Number(get('minute')), second: Number(get('second')),
    weekday: get('weekday'),
  };
}

/** How far `timeZone`'s clocks are ahead of UTC at the instant `ms`, in ms (Asia/Taipei: +8h). */
function offsetAt(ms: number, timeZone: string): number {
  const w = wallParts(ms, timeZone);
  const wallAsUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return wallAsUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant at which clocks in `timeZone` show `local` ("YYYY-MM-DDTHH:mm"),
 * or null if `local` isn't a real date and time (e.g. February 30th).
 * A time skipped by a daylight-saving jump resolves to just after the jump.
 */
export function zonedWallTimeToUtc(local: string, timeZone: string): Date | null {
  const m = LOCAL_DATE_TIME.exec(local);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) return null;
  // Date.UTC rolls 2026-02-30 over to March 2nd; catch that.
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return null;

  // Pretend the wall time is UTC, then shift by the zone's offset. Near a
  // daylight-saving change the offset differs on either side, so try both.
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = offsetAt(guess, timeZone);
  const second = offsetAt(guess - first, timeZone);
  const candidates = [...new Set([guess - first, guess - second])];
  const shows = (ms: number) => {
    const w = wallParts(ms, timeZone);
    return w.year === year && w.month === month && w.day === day && w.hour === hour && w.minute === minute;
  };
  const exact = candidates.filter(shows);
  // Usually one candidate matches. When clocks fall back the time happens
  // twice: take the first. When they spring forward it never happens: take
  // the later candidate, which is the same time after the jump.
  return new Date(exact.length > 0 ? Math.min(...exact) : Math.max(...candidates));
}

/** e.g. "Monday 2026-11-23 14:05" as shown on clocks in `timeZone`. */
export function describeInZone(date: Date, timeZone: string): string {
  const w = wallParts(date.getTime(), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${w.weekday} ${w.year}-${pad(w.month)}-${pad(w.day)} ${pad(w.hour)}:${pad(w.minute)}`;
}

/** ISO instant → "YYYY-MM-DDTHH:mm" in this device's time zone, for <input type="datetime-local">. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The reverse of `toLocalInput`; '' (input cleared) → null. */
export function fromLocalInput(value: string): string | null {
  if (!LOCAL_DATE_TIME.test(value)) return null;
  // A date-time string without an offset is parsed in the device's time zone.
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
