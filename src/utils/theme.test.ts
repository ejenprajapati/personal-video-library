import { describe, expect, it } from 'vitest';
import { resolveEffectiveTheme } from './theme';

describe('resolveEffectiveTheme', () => {
  it('light always resolves light, dark always resolves dark', () => {
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('light', false)).toBe('light');
    expect(resolveEffectiveTheme('dark', true)).toBe('dark');
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
  });

  it('system follows the OS scheme', () => {
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');
  });

  it('absent preference defaults to system', () => {
    expect(resolveEffectiveTheme(undefined, true)).toBe('dark');
    expect(resolveEffectiveTheme(undefined, false)).toBe('light');
  });
});
