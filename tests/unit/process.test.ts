import { describe, expect, it, vi } from 'vitest';
import { buildProcessPrompt, MAX_PROMPT_CHARS, parseProcessResult, processText, type ProcessInput } from '@/lib/ai/process';

// Monday 2026-11-23 14:05 in Taipei (UTC+8, no daylight saving).
const input: ProcessInput = { rawText: '', capturedAt: '2026-11-23T06:05:00Z', timeZone: 'Asia/Taipei' };

const recorded = {
  zhTodo: '{"type":"todo","title":"修理腳踏車","summary":"週末前把腳踏車的煞車修好。","next_steps":["查附近車行營業時間","週六早上送修"],"context":"phone","effort":"medium"}',
  enIdeaFenced: '```json\n{"type":"idea","title":"Idea capture PWA","summary":"An app to capture ideas fast.","next_steps":["Write a spec"],"context":"laptop","effort":"long"}\n```',
};

describe('parseProcessResult', () => {
  it('accepts a recorded Chinese todo response', () => {
    const r = parseProcessResult(recorded.zhTodo, input);
    expect(r.type).toBe('todo');
    expect(r.next_steps).toHaveLength(2);
  });

  it('accepts a fenced response', () => {
    expect(parseProcessResult(recorded.enIdeaFenced, input).context).toBe('laptop');
  });

  it('rejects an unknown type', () => {
    expect(() => parseProcessResult(recorded.zhTodo.replace('"todo"', '"chore"'), input)).toThrow('Invalid AI result');
  });

  it('has no reminder when the model gives none', () => {
    expect(parseProcessResult(recorded.zhTodo, input).remind_at).toBeNull();
  });

  it('turns a local reminder time into the UTC instant', () => {
    const r = parseProcessResult(recorded.zhTodo.replace('}', ',"remind_at":"2026-11-24T15:00"}'), input);
    expect(r.remind_at).toBe('2026-11-24T07:00:00.000Z'); // 15:00 in Taipei = 07:00 UTC
  });

  it('drops a reminder that is malformed or before the capture, but keeps the rest', () => {
    for (const bad of ['"tomorrow 3pm"', '"2026-11-20T15:00"', '"2026-02-30T09:00"']) {
      const r = parseProcessResult(recorded.zhTodo.replace('}', `,"remind_at":${bad}}`), input);
      expect(r.remind_at).toBeNull();
      expect(r.title).toBe('修理腳踏車');
    }
  });

  it('rejects a missing field', () => {
    expect(() => parseProcessResult('{"type":"idea","title":"x"}', input)).toThrow('Invalid AI result');
  });
});

describe('buildProcessPrompt', () => {
  it('wraps the raw text', () => {
    expect(buildProcessPrompt({ ...input, rawText: 'buy milk 買牛奶' })).toContain('<capture>\nbuy milk 買牛奶\n</capture>');
  });

  it('tells the model when and where the note was captured, so it can read "明天"', () => {
    expect(buildProcessPrompt(input)).toContain('<captured_at>Monday 2026-11-23 14:05 (time zone Asia/Taipei)</captured_at>');
  });

  it('truncates very long dictation instead of rejecting it', () => {
    const prompt = buildProcessPrompt({ ...input, rawText: 'a'.repeat(MAX_PROMPT_CHARS + 500) });
    expect(prompt).toContain('a'.repeat(MAX_PROMPT_CHARS));
    expect(prompt).not.toContain('a'.repeat(MAX_PROMPT_CHARS + 1));
    expect(prompt).toContain('[truncated]');
  });
});

describe('processText', () => {
  it('calls the Haiku model and returns the parsed result', async () => {
    const complete = vi.fn().mockResolvedValue(recorded.zhTodo);
    const r = await processText({ ...input, rawText: '腳踏車煞車壞了 週末前要修' }, complete);
    expect(r.title).toBe('修理腳踏車');
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ model: 'claude-haiku-4-5-20251001', timeoutMs: 30_000 }));
  });
});
