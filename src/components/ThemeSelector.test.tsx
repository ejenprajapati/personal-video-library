import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ThemeSelector from './ThemeSelector';

describe('ThemeSelector', () => {
  it('shows Appearance with Light/Dark/System options', () => {
    render(<ThemeSelector value="dark" onChange={() => undefined} />);
    const select = screen.getByRole('combobox', { name: 'Appearance' });
    expect(select).toHaveValue('dark');
    expect(screen.getByLabelText('Appearance').querySelectorAll('option')).toHaveLength(3);
  });

  it('calls onChange with the selected option', () => {
    const onChange = vi.fn();
    render(<ThemeSelector value="system" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Appearance' }), {
      target: { value: 'light' },
    });
    expect(onChange).toHaveBeenCalledWith('light');
  });

  it('collapsed mode renders icon-only buttons with accessible names', () => {
    render(<ThemeSelector value="light" onChange={() => undefined} collapsed />);
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Dark' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'System' })).toBeTruthy();
  });
});
