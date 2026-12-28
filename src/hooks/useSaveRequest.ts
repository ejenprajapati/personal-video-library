import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveResult } from '../types/messages';
import { createId } from '../utils/id';

/**
 * Caller-side save state machine (ARCHITECTURE §6.5).
 *
 * The calling UI — never the ephemeral service worker — owns the response
 * timeout. Outcomes: pending → saved | duplicate (only on a confirmed
 * SaveResult for the current requestId) | failed (confirmed error) |
 * unknown (timeout / lost response / messaging error: the operation may
 * already have completed). Success is never shown without confirmation.
 */
export const SAVE_RESPONSE_TIMEOUT_MS = 8000;

export type SaveRequestState =
  | { phase: 'idle' }
  | { phase: 'pending'; requestId: string }
  | { phase: 'saved'; itemId: string }
  | { phase: 'duplicate'; itemId: string }
  | { phase: 'failed'; message: string }
  | { phase: 'unknown'; message: string };

export type SaveSender = (requestId: string) => Promise<unknown>;

function isSaveResult(value: unknown): value is SaveResult {
  if (value == null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record['requestId'] === 'string' &&
    (record['status'] === 'saved' ||
      record['status'] === 'duplicate' ||
      record['status'] === 'error')
  );
}

export function useSaveRequest() {
  const [state, setState] = useState<SaveRequestState>({ phase: 'idle' });
  const currentRequestId = useRef<string>('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    currentRequestId.current = '';
    clearTimer();
    setState({ phase: 'idle' });
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  const run = useCallback(
    async (send: SaveSender): Promise<void> => {
      clearTimer();
      const requestId = createId();
      currentRequestId.current = requestId;
      setState({ phase: 'pending', requestId });

      let timedOut = false;
      const timeoutPromise = new Promise<'timeout'>((resolve) => {
        timer.current = setTimeout(() => {
          timedOut = true;
          resolve('timeout');
        }, SAVE_RESPONSE_TIMEOUT_MS);
      });

      const sendPromise = Promise.resolve()
        .then(() => send(requestId))
        .then(
          (value) => ({ kind: 'response' as const, value }),
          () => ({ kind: 'error' as const, value: undefined }),
        );

      const winner = await Promise.race([sendPromise, timeoutPromise]);
      clearTimer();

      // A newer attempt (or reset) owns the UI now; ignore stale outcomes.
      if (currentRequestId.current !== requestId) return;

      if (winner === 'timeout' || timedOut) {
        setState({
          phase: 'unknown',
          message:
            'No confirmation received — this may already be saved. Check your library or retry safely.',
        });
        return;
      }
      if (winner.kind === 'error' || !isSaveResult(winner.value)) {
        setState({
          phase: 'unknown',
          message:
            'No confirmation received — this may already be saved. Check your library or retry safely.',
        });
        return;
      }
      const result = winner.value;
      if (result.requestId !== requestId) {
        setState({
          phase: 'unknown',
          message:
            'No confirmation received — this may already be saved. Check your library or retry safely.',
        });
        return;
      }
      if (result.status === 'saved') {
        setState({ phase: 'saved', itemId: result.itemId });
      } else if (result.status === 'duplicate') {
        setState({ phase: 'duplicate', itemId: result.itemId });
      } else {
        setState({ phase: 'failed', message: result.message });
      }
    },
    [clearTimer],
  );

  return { state, run, reset };
}
