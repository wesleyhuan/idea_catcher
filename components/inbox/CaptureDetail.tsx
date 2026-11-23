'use client';

import { useState, type ReactNode } from 'react';
import { CAPTURE_TYPES, CONTEXTS, EFFORTS, type Capture, type CaptureStatus } from '@/lib/types';
import type { CapturePatch } from '@/lib/client/captureRepo';
import { CONTEXT_LABELS, EFFORT_LABELS } from '@/lib/labels';
import { logger } from '@/lib/logger';
import { fromLocalInput, toLocalInput } from '@/lib/time';

const log = logger('capture-detail');

type Props = {
  capture: Capture;
  onUpdate: (patch: CapturePatch) => Promise<void>;
  onDelete: () => Promise<void>;
  specSlot?: ReactNode;
};

const field = 'w-full rounded-lg border border-neutral-300 bg-transparent px-2 py-1 text-base dark:border-neutral-700';

export function CaptureDetail({ capture: c, onUpdate, onDelete, specSlot }: Props) {
  const [draft, setDraft] = useState({
    title: c.title ?? '',
    summary: c.summary ?? '',
    type: c.type ?? 'idea',
    context: c.context ?? 'anywhere',
    effort: c.effort ?? 'quick',
    next_steps: c.next_steps.join('\n'),
    remind_at: toLocalInput(c.remind_at),
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof draft) =>
    (e: { target: { value: string } }) => setDraft({ ...draft, [key]: e.target.value });

  async function run(patch: CapturePatch) {
    setBusy(true);
    try {
      await onUpdate(patch);
    } catch (err) {
      log.error('onUpdate failed', { id: c.id, patch, err });
    } finally {
      setBusy(false);
    }
  }

  const saveEdits = () => run({
    ...draft,
    next_steps: draft.next_steps.split('\n').map((s) => s.trim()).filter(Boolean),
    remind_at: fromLocalInput(draft.remind_at),
    user_edited: true,
    processing: 'done',
  });
  const setStatus = (status: CaptureStatus) => run({ status });

  async function remove() {
    // Deleting can't be undone (Archive is the reversible option), so ask first.
    if (!window.confirm(`Delete "${c.title || c.raw_text.slice(0, 60)}" permanently? This can't be undone.`)) return;
    setBusy(true);
    try {
      await onDelete();
    } catch (err) {
      log.error('onDelete failed', { id: c.id, err });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <input aria-label="Title" className={`${field} font-semibold`} value={draft.title} onChange={set('title')} />
      <textarea aria-label="Summary" rows={3} className={field} value={draft.summary} onChange={set('summary')} />
      <div className="grid grid-cols-3 gap-2">
        <select aria-label="Edit type" className={field} value={draft.type} onChange={set('type')}>
          {CAPTURE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Edit context" className={field} value={draft.context} onChange={set('context')}>
          {CONTEXTS.map((x) => <option key={x} value={x}>{CONTEXT_LABELS[x]}</option>)}
        </select>
        <select aria-label="Edit effort" className={field} value={draft.effort} onChange={set('effort')}>
          {EFFORTS.map((x) => <option key={x} value={x}>{EFFORT_LABELS[x]}</option>)}
        </select>
      </div>
      <label className="block text-sm text-neutral-500">
        Next steps (one per line)
        <textarea aria-label="Next steps" rows={3} className={field} value={draft.next_steps} onChange={set('next_steps')} />
      </label>
      <div className="space-y-1 text-sm text-neutral-500">
        <label className="block">
          Reminder 提醒時間
          <div className="flex gap-2">
            <input aria-label="Reminder" type="datetime-local" className={field}
              value={draft.remind_at} onChange={set('remind_at')} />
            {draft.remind_at && (
              <button type="button" className="shrink-0 rounded-lg border px-2"
                onClick={() => setDraft({ ...draft, remind_at: '' })}>Clear</button>
            )}
          </div>
        </label>
        {/* The calendar file is built from the saved time, so it only matches an unchanged draft. */}
        {c.remind_at && draft.remind_at === toLocalInput(c.remind_at) && (
          <a href={`/api/captures/${c.id}/calendar`}
            className="inline-block rounded-lg border border-amber-500 px-3 py-1 text-amber-600">
            📅 Add to Calendar 加入行事曆
          </a>
        )}
        {draft.remind_at !== toLocalInput(c.remind_at) && <p>Save edits to update the reminder.</p>}
      </div>
      <details className="text-sm text-neutral-500">
        <summary>Original capture</summary>
        <p className="mt-1 whitespace-pre-wrap">{c.raw_text}</p>
      </details>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={saveEdits} className="rounded-lg border px-3 py-1">Save edits</button>
        <button disabled={busy} onClick={() => setStatus('done')} className="rounded-lg bg-green-600 px-3 py-1 text-white">Done</button>
        <button disabled={busy} onClick={() => setStatus('archived')} className="rounded-lg border px-3 py-1">Archive</button>
        {c.status !== 'inbox' && (
          <button disabled={busy} onClick={() => setStatus('inbox')} className="rounded-lg border px-3 py-1">Back to inbox</button>
        )}
        <button disabled={busy} onClick={remove}
          className="ml-auto rounded-lg border border-red-300 px-3 py-1 text-red-600 dark:border-red-800">Delete</button>
      </div>
      {specSlot}
    </div>
  );
}
