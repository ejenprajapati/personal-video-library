import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSaveRequest } from './useSaveRequest';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useSaveRequest outcome semantics (ARCHITECTURE §6.5)', () => {
  it('confirmed saved result transitions to saved', async () => {
    const { result } = renderHook(() => useSaveRequest());
    await act(async () => {
      await result.current.run((requestId) =>
        Promise.resolve({ status: 'saved', requestId, itemId: 'item-1' }),
      );
    });
    expect(result.current.state).toEqual({ phase: 'saved', itemId: 'item-1' });
  });

  it('confirmed error result transitions to failed (not unknown)', async () => {
    const { result } = renderHook(() => useSaveRequest());
    await act(async () => {
      await result.current.run((requestId) =>
        Promise.resolve({ status: 'error', requestId, message: 'Nope.' }),
      );
    });
    expect(result.current.state).toEqual({ phase: 'failed', message: 'Nope.' });
  });

  it('caller timeout yields unknown, then retry resolves as duplicate', async () => {
    const { result } = renderHook(() => useSaveRequest());

    await act(async () => {
      void result.current.run(() => new Promise<unknown>(() => undefined));
    });
    expect(result.current.state.phase).toBe('pending');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(result.current.state.phase).toBe('unknown');

    // Retry: the original actually completed, so the duplicate check wins.
    await act(async () => {
      await result.current.run((requestId) =>
        Promise.resolve({ status: 'duplicate', requestId, itemId: 'item-9' }),
      );
    });
    expect(result.current.state).toEqual({ phase: 'duplicate', itemId: 'item-9' });
  });

  it('a rejected send (lost response) is unknown, never saved', async () => {
    const { result } = renderHook(() => useSaveRequest());
    await act(async () => {
      await result.current.run(() => Promise.reject(new Error('port closed')));
    });
    expect(result.current.state.phase).toBe('unknown');
  });
});
