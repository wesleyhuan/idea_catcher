import { z } from 'zod';
import { CAPTURE_TYPES, CONTEXTS, EFFORTS } from '@/lib/types';
import type { CompleteFn } from '@/lib/ai/types';
import { MODELS, TIMEOUTS } from '@/lib/ai/models';
import { extractJson } from '@/lib/ai/json';
import { claudeComplete } from '@/lib/claude';
import { logger } from '@/lib/logger';
import { describeInZone, LOCAL_DATE_TIME, zonedWallTimeToUtc } from '@/lib/time';

const log = logger('ai/process');

export const MAX_PROMPT_CHARS = 8000;

/** What the model must answer. remind_at is a wall-clock time in the user's zone. */
export const AiResultSchema = z.object({
  type: z.enum(CAPTURE_TYPES),
  title: z.string().min(1).max(120),
  summary: z.string().max(1000),
  next_steps: z.array(z.string().min(1).max(300)).max(5),
  context: z.enum(CONTEXTS),
  effort: z.enum(EFFORTS),
  // A bad or missing time only drops the reminder; it doesn't fail the whole capture.
  remind_at: z.string().regex(LOCAL_DATE_TIME).nullable().catch(null),
});

/** What gets saved: like the model's answer, but remind_at is a UTC instant (ISO). */
export type ProcessResult = Omit<z.infer<typeof AiResultSchema>, 'remind_at'> & { remind_at: string | null };

/** The capture plus what's needed to read relative times like "明天" in it. */
export type ProcessInput = { rawText: string; capturedAt: string; timeZone: string };

export const LANGUAGE_RULE =
  "Write in the note's dominant language. If it is Chinese, use Traditional Chinese (繁體中文), never Simplified. Keep technical terms in English.";

const SYSTEM = `You organize quick personal captures (ideas, chores) that were typed or dictated on a phone, often in mixed Chinese and English.
Reply with ONLY a JSON object, no prose, with exactly these keys:
- "type": one of "idea", "todo", "reminder", "reference", "question"
- "title": a short clean title, at most 60 characters
- "summary": 1-2 sentences
- "next_steps": 1-3 concrete actions (array of strings)
- "context": where the next step is best done: "laptop", "phone" or "anywhere"
- "effort": "quick" (under 15 min), "medium" (under 1 hour) or "long"
- "remind_at": if the note asks to be reminded, or names a day or time to do it, that local date and time as "YYYY-MM-DDTHH:mm", worked out from <captured_at> (e.g. 明天下午三點 → the next day at 15:00; a day with no time → 09:00 that day); otherwise null. Never invent a time the note doesn't imply.
${LANGUAGE_RULE} Fix obvious dictation mistakes.`;

export function buildProcessPrompt({ rawText, capturedAt, timeZone }: ProcessInput): string {
  const text = rawText.length > MAX_PROMPT_CHARS
    ? `${rawText.slice(0, MAX_PROMPT_CHARS)}\n[truncated]`
    : rawText;
  const when = `${describeInZone(new Date(capturedAt), timeZone)} (time zone ${timeZone})`;
  return `<captured_at>${when}</captured_at>\n<capture>\n${text}\n</capture>`;
}

/**
 * Turns the model's local reminder time into a UTC instant. Drops it when it
 * isn't a real time, or lies before the capture was made (nobody asks to be
 * reminded in the past; the model misread a date).
 */
export function resolveReminder(local: string | null, { capturedAt, timeZone }: ProcessInput): string | null {
  if (!local) return null;
  const at = zonedWallTimeToUtc(local, timeZone);
  if (!at || at.getTime() < Date.parse(capturedAt)) {
    log.warn('dropping reminder', { local, capturedAt, timeZone });
    return null;
  }
  return at.toISOString();
}

export function parseProcessResult(text: string, input: ProcessInput): ProcessResult {
  const result = AiResultSchema.safeParse(extractJson(text));
  if (!result.success) {
    log.error('model output failed validation', { text, issues: result.error.issues });
    throw new Error(`Invalid AI result: ${result.error.message}`);
  }
  return { ...result.data, remind_at: resolveReminder(result.data.remind_at, input) };
}

export async function processText(input: ProcessInput, complete: CompleteFn = claudeComplete): Promise<ProcessResult> {
  const text = await complete({
    model: MODELS.process,
    system: SYSTEM,
    prompt: buildProcessPrompt(input),
    maxTokens: 800,
    timeoutMs: TIMEOUTS.haiku,
    tag: 'process',
  });
  return parseProcessResult(text, input);
}
