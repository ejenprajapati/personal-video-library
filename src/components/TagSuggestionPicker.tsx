import { Check } from 'lucide-react';
import { cn } from '../utils/cn';
import { normaliseNameKey } from '../utils/text';

interface TagSuggestionPickerProps {
  suggestions: string[];
  /** Normalised (lower-cased) keys of currently selected suggestions. */
  selectedKeys: string[];
  onToggle: (tag: string) => void;
}

/**
 * Selectable smart-tag chips shared by the popup save flow and the
 * keyboard-shortcut tagging page (Phase 2.1.1). Selected chips are
 * filled with a check; unselected are muted outlines. Purely
 * presentational — selection state lives with the parent.
 */
export default function TagSuggestionPicker({
  suggestions,
  selectedKeys,
  onToggle,
}: TagSuggestionPickerProps) {
  return (
    <div className="flex flex-wrap gap-1">
      {suggestions.map((tag) => {
        const selected = selectedKeys.includes(normaliseNameKey(tag));
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={selected}
            onClick={() => onToggle(tag)}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
              selected
                ? 'bg-primary text-primary-foreground'
                : 'border border-border text-muted-foreground',
            )}
          >
            {selected && <Check className="size-3" aria-hidden />}
            {tag}
          </button>
        );
      })}
    </div>
  );
}
