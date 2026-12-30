import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Tag } from '../types/entities';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { cn } from '../utils/cn';
import { normaliseNameKey } from '../utils/text';

export interface PendingManualTag {
  key: string;
  name: string;
  existingTagId?: string;
}

interface TagEditorProps {
  assignedTags: Tag[];
  suggestions?: string[];
  suggestedKeys?: string[];
  onSuggestedToggle?: (tag: string) => void;
  manualTags?: PendingManualTag[];
  onManualTagsChange?: (tags: PendingManualTag[]) => void;
  onRemoveAssignedTag?: (tag: Tag) => void;
  className?: string;
  compactSaveMode?: boolean;
}

/**
 * Reusable tag UI (Phase 3.3). It does not touch IndexedDB: callers pass
 * assigned tags and add/remove callbacks. Manual entries are pending by
 * default until the caller confirms persistence (save or dialog autosave).
 * Case-insensitive duplicate detection preserves existing tag display names.
 */
export default function TagEditor({
  assignedTags,
  suggestions = [],
  suggestedKeys,
  onSuggestedToggle,
  manualTags = [],
  onManualTagsChange,
  onRemoveAssignedTag,
  className,
  compactSaveMode = false,
}: TagEditorProps) {
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const allExistingKeys = useMemo(
    () => new Set(assignedTags.map((tag) => normaliseNameKey(tag.name))),
    [assignedTags],
  );

  const addDraft = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) {
      setMessage('Enter a tag name.');
      return;
    }
    const key = normaliseNameKey(name);
    if (allExistingKeys.has(key) || manualTags.some((tag) => tag.key === key)) {
      setMessage('That tag is already in this item.');
      return;
    }
    const existing = assignedTags.find((tag) => normaliseNameKey(tag.name) === key);
    onManualTagsChange?.([
      ...manualTags,
      {
        key,
        name: existing?.name ?? name,
        existingTagId: existing?.id,
      },
    ]);
    setDraft('');
    setMessage(null);
  };

  return (
    <div className={cn('space-y-3', className)}>
      {assignedTags.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Current tags</p>
          <div className="flex flex-wrap gap-1">
            {assignedTags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-1 text-xs"
              >
                {tag.name}
                {onRemoveAssignedTag && (
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag.name}`}
                    onClick={() => onRemoveAssignedTag(tag)}
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {suggestions.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            Suggested tags
          </p>
          <div className="flex flex-wrap gap-1">
            {suggestions.map((tag) => {
              const key = normaliseNameKey(tag);
              const selected = suggestedKeys?.includes(key) ?? false;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSuggestedToggle?.(tag)}
                  className={cn(
                    'rounded-full border px-2 py-1 text-xs font-medium',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border text-muted-foreground hover:bg-accent',
                  )}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">
          Add your own tags
        </p>
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setMessage(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addDraft();
              }
            }}
            placeholder="Enter a tag"
            aria-label="New tag"
            className={compactSaveMode ? 'h-8' : undefined}
          />
          <Button type="button" size="sm" variant="outline" onClick={addDraft}>
            <Plus className="size-4" aria-hidden /> Add
          </Button>
        </div>
        {message && (
          <p className="mt-1 text-xs text-destructive" role="alert">{message}</p>
        )}
        {manualTags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {manualTags.map((tag) => (
              <span
                key={tag.key}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-1 text-xs"
              >
                {tag.name}
                <button
                  type="button"
                  aria-label={`Remove pending tag ${tag.name}`}
                  onClick={() =>
                    onManualTagsChange?.(
                      manualTags.filter((entry) => entry.key !== tag.key),
                    )
                  }
                >
                  <X className="size-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
