/**
 * Builds an iCalendar (.ics, RFC 5545) file holding one event with an alert,
 * which the phone's Calendar app imports and then reminds about on its own.
 *
 * Three format rules matter here:
 * - Times are written in UTC as YYYYMMDDTHHMMSSZ.
 * - In text values, `\`, `;` and `,` are escaped with `\`, and a newline is written as `\n`.
 * - A line may be at most 75 bytes (UTF-8 bytes, not characters: 中 is 3 bytes).
 *   Longer lines are "folded": broken up, with each continuation line starting with a space.
 */

export type ReminderEvent = {
  uid: string; // stable per capture, so adding it again updates the same event
  title: string;
  description: string;
  start: Date;
  minutes: number;
  url?: string;
  stamp: Date; // when the file was made
};

const MAX_LINE_BYTES = 75;
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function icsDate(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Splits a line into ≤ 75-byte pieces without cutting a character in half. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) { // for…of walks whole characters (code points), not UTF-16 halves
    const n = bytes(ch);
    const limit = out.length === 0 ? MAX_LINE_BYTES : MAX_LINE_BYTES - 1; // continuation lines lose a byte to the leading space
    if (size + n > limit) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

export function buildReminderIcs(e: ReminderEvent): string {
  const end = new Date(e.start.getTime() + e.minutes * 60_000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Idea Catcher//Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${icsDate(e.stamp)}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${escapeText(e.title)}`,
    ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    // The alert: fires at the start time ("0 minutes before").
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT0M',
    `DESCRIPTION:${escapeText(e.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
