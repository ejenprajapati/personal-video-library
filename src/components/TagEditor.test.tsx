import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TagEditor from './TagEditor';

describe('TagEditor', () => {
  it('adds one trimmed manual tag on Enter and avoids pending duplicates case-insensitively', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <TagEditor
        assignedTags={[]}
        manualTags={[]}
        onManualTagsChange={onChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'New tag' });
    fireEvent.change(input, { target: { value: '  Backend  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith([{ key: 'backend', name: 'Backend', existingTagId: undefined }]);

    rerender(
      <TagEditor
        assignedTags={[]}
        manualTags={[{ key: 'backend', name: 'Backend' }]}
        onManualTagsChange={onChange}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'New tag' }), { target: { value: 'backend' } });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'New tag' }), { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('already');
  });

  it('adds multiple pending tags and exposes removal controls', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <TagEditor
        assignedTags={[]}
        manualTags={[]}
        onManualTagsChange={onChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'New tag' });
    fireEvent.change(input, { target: { value: 'Learning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    rerender(
      <TagEditor
        assignedTags={[]}
        manualTags={[{ key: 'learning', name: 'Learning' }]}
        onManualTagsChange={onChange}
      />,
    );
    expect(screen.getByText('Learning')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove pending tag Learning' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('reuses existing tag display name for case-insensitive matches', () => {
    const onChange = vi.fn();
    render(
      <TagEditor
        assignedTags={[{
          id: 'tag-1',
          name: 'Machine Learning',
          normalisedName: 'machine learning',
          createdAt: 1,
        }]}
        manualTags={[]}
        onManualTagsChange={onChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'New tag' });
    fireEvent.change(input, { target: { value: 'machine learning' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('already');
  });

  it('toggles smart suggestions and renders pending manual chips', () => {
    const onToggle = vi.fn();
    render(
      <TagEditor
        assignedTags={[]}
        suggestions={['Python', 'Tutorial']}
        suggestedKeys={['python']}
        onSuggestedToggle={onToggle}
        manualTags={[{ key: 'backend', name: 'Backend' }]}
        onManualTagsChange={() => undefined}
      />,
    );
    const python = screen.getByRole('button', { name: 'Python' });
    expect(python).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(python);
    expect(onToggle).toHaveBeenCalledWith('Python');
    expect(screen.getByText('Backend')).toBeTruthy();
  });
});
