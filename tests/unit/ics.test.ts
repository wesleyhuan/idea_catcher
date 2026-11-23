import { describe, expect, it } from 'vitest';
import { buildReminderIcs, escapeText, foldLine, icsDate } from '@/lib/ics';

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

describe('icsDate', () => {
  it('writes UTC as YYYYMMDDTHHMMSSZ', () => {
    expect(icsDate(new Date('2026-11-24T07:00:00.000Z'))).toBe('20261124T070000Z');
  });
});

describe('escapeText', () => {
  it('escapes the characters that have meaning in iCalendar text', () => {
    expect(escapeText('a\\b;c,d\ne')).toBe('a\\\\b\;c\\,d\\ne');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:買牛奶')).toBe('SUMMARY:買牛奶');
  });

  it('keeps every line within 75 bytes without splitting a Chinese character', () => {
    const line = `SUMMARY:${'繳電費'.repeat(20)}`; // 8 + 180 bytes
    const pieces = foldLine(line).split('\r\n');
    expect(pieces.length).toBeGreaterThan(1);
    pieces.forEach((p, i) => {
      expect(utf8Bytes(p)).toBeLessThanOrEqual(75);
      if (i > 0) expect(p.startsWith(' ')).toBe(true);
    });
    // Unfolding (drop each CRLF + space) gives back the original.
    expect(foldLine(line).replace(/\r\n /g, '')).toBe(line);
  });
});

describe('buildReminderIcs', () => {
  const ics = buildReminderIcs({
    uid: 'c1@idea-catcher',
    title: '繳電費, 水費',
    description: '月底前繳。\n• 打開銀行 app',
    start: new Date('2026-11-24T07:00:00Z'),
    minutes: 15,
    url: 'https://example.com/inbox',
    stamp: new Date('2026-11-23T06:05:00Z'),
  });

  it('is one event with an alert at its start time, CRLF line endings', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('\r\nDTSTART:20261124T070000Z\r\n');
    expect(ics).toContain('\r\nDTEND:20261124T071500Z\r\n');
    expect(ics).toContain('\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT0M\r\n');
    expect(ics).toContain('\r\nUID:c1@idea-catcher\r\n');
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('escapes the title and description', () => {
    expect(ics).toContain('SUMMARY:繳電費\\, 水費');
    expect(ics).toContain('DESCRIPTION:月底前繳。\\n• 打開銀行 app');
  });
});
