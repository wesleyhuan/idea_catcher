import { z } from 'zod';
import { jsonError, requireUser } from '@/lib/server/route';
import { makeCaptureRepo } from '@/lib/server/captureRepo';
import { buildReminderIcs } from '@/lib/ics';
import { logger } from '@/lib/logger';

const log = logger('api/calendar');
const REMINDER_MINUTES = 15;

/** The capture's reminder as an .ics file; opening it offers "Add to Calendar". */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (!auth) return jsonError(401, 'unauthorized');

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return jsonError(400, 'bad_request');

  try {
    const capture = await makeCaptureRepo(auth.db).get(id.data);
    if (!capture) return jsonError(404, 'not_found');
    if (!capture.remind_at) return jsonError(404, 'no_reminder');

    const ics = buildReminderIcs({
      uid: `${capture.id}@idea-catcher`,
      title: capture.title || capture.raw_text.slice(0, 60),
      description: [capture.summary, ...capture.next_steps.map((s) => `• ${s}`)].filter(Boolean).join('\n'),
      start: new Date(capture.remind_at),
      minutes: REMINDER_MINUTES,
      url: new URL('/inbox', req.url).toString(),
      stamp: new Date(),
    });
    log.info('ics sent', { id: capture.id });
    return new Response(ics, {
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'attachment; filename="reminder.ics"',
        'cache-control': 'private, no-store',
      },
    });
  } catch (err) {
    log.error('calendar export failed', { id: id.data, err });
    return jsonError(500, 'internal_error');
  }
}
