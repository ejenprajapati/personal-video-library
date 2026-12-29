import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ThemeSelector from './ThemeSelector';

describe('ThemeSelector', () => {
  it('shows Light/Dark/System with icons and pressed active state', () => {
    render(<ThemeSelector value="dark" onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('calls onChange with the clicked option', () => {
    const onChange = vi.fn();
    render(<ThemeSelector value="system" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(onChange).toHaveBeenCalledWith('light');
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(onChange).toHaveBeenCalledWith('dark');
  });

  it('collapsed mode renders icon-only buttons with accessible names', () => {
    render(<ThemeSelector value="light" onChange={() => undefined} collapsed />);
    expect(screen.getByRole('button', { name: 'Light' })).toBeTruthy();
    expect(screen.queryByText('Dark')).toBeNull();
  });
});
