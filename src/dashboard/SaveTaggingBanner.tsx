import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, X } from 'lucide-react';
import { Button } from '../components/ui/button';
import TagEditor, { type PendingManualTag } from '../components/TagEditor';
import { useItem, usePreferences } from '../hooks/useItems';
import { tagsForItem, assignTagByName } from '../db/services/tags';
import { reclassifyItem } from '../db/services/items';
import { suggestTags } from '../services/tags/suggestTags';
import { normaliseNameKey } from '../utils/text';

interface SaveTaggingBannerProps {
  itemId: string;
  duplicate?: boolean;
  onClose: () => void;
}

/**
 * Tagging interface opened after a keyboard-shortcut save (Phase 2.1.1).
 * The item is already persisted when this appears; selecting/applying tags
 * is optional and closing (or skipping) never undoes the save. Suggestions
 * remain available later in the dashboard Organize panel.
 */
export default function SaveTaggingBanner({ itemId, duplicate = false, onClose }: SaveTaggingBannerProps) {
  const item = useItem(itemId);
  const preferences = usePreferences();
  const assignedTags = useLiveQuery(() => tagsForItem(itemId), [itemId]);
  const [selectedState, setSelectedState] = useState<string[] | null>(null);
  const [appliedNames, setAppliedNames] = useState<string[] | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [classificationChoice, setClassificationChoice] = useState<
    'video' | 'movie' | 'tv-series' | 'anime' | 'playlist' | 'bookmark' | null
  >(null);
  const [classificationApplied, setClassificationApplied] = useState(false);
  const [classificationError, setClassificationError] = useState<string | null>(null);
  const [manualTags, setManualTags] = useState<PendingManualTag[]>([]);

  const suggestions = useMemo(() => {
    if (!item || !assignedTags || preferences?.smartTagsEnabled === false) return [];
    return suggestTags({
      title: item.title,
      description: item.description,
      creator: item.creator,
      sourceName: item.sourceName,
      contentType: item.contentType,
      existingTagNames: assignedTags.map((tag) => tag.name),
    });
  }, [item, assignedTags, preferences]);

  // Default selection: all suggestions (Phase 2.1 popup behaviour).
  const selectedKeys =
    selectedState ?? suggestions.map((tag) => normaliseNameKey(tag));

  const lowConfidence = item?.classificationConfidence === 'low';
  const suggestedType = item?.contentType === 'other' ? 'bookmark' : item?.contentType;
  const classificationTypes = ['video', 'movie', 'tv-series', 'anime', 'playlist', 'bookmark'] as const;

  const handleToggle = (tag: string) => {
    const key = normaliseNameKey(tag);
    setSelectedState(
      selectedKeys.includes(key)
        ? selectedKeys.filter((existing) => existing !== key)
        : [...selectedKeys, key],
    );
  };

  const handleAddSelected = async () => {
    if (!item) return;
    const selectedDisplays = suggestions.filter((tag) =>
      selectedKeys.includes(normaliseNameKey(tag)),
    );
    if (selectedDisplays.length === 0 && manualTags.length === 0) return;
    setApplying(true);
    setApplyError(null);
    try {
      await Promise.all([
        ...selectedDisplays.map((tag) => assignTagByName(item.id, tag, 'suggested')),
        ...manualTags.map((tag) => assignTagByName(item.id, tag.name, 'manual')),
      ]);
      setAppliedNames([...selectedDisplays, ...manualTags.map((tag) => tag.name)]);
      setManualTags([]);
    } catch {
      setApplyError(
        'Tags could not be added — the video is still saved. You can retry or use Organize below.',
      );
    } finally {
      setApplying(false);
    }
  };

  const handleConfirmClassification = async () => {
    if (!item) return;
    // Untouched select means "accept the suggested type" — the effective
    // choice must mirror the displayed select value, not the raw state.
    const effectiveChoice = classificationChoice ?? suggestedType ?? 'bookmark';
    const incompatible = Boolean(
      item.seriesId && effectiveChoice !== 'tv-series' && effectiveChoice !== 'anime',
    );
    if (
      incompatible &&
      !window.confirm(
        'This item belongs to a series. Changing its type will detach it from the series. Continue?',
      )
    ) {
      setClassificationError('Type not changed. The item and its series relationship were preserved.');
      return;
    }
    try {
      await reclassifyItem(item.id, effectiveChoice, incompatible);
      setClassificationApplied(true);
    } catch {
      setClassificationError('Type could not be changed. The saved item remains in your library.');
    }
  };

  if (duplicate) {
    return (
      <section
        aria-label="Already in your library"
        className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Already in your library.</h3>
            {item && (
              <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
                {item.title} · {item.sourceName}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close tagging"
            onClick={onClose}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mt-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              document
                .querySelector(`[data-item-id="${itemId}"]`)
                ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
            }}
          >
            Open existing item
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Add tags to the saved video"
      className="mb-4 rounded-lg border border-primary/40 bg-accent/40 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Saved — add tags?</h3>
          {item && (
            <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{item.title}</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Close tagging"
          onClick={onClose}
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      {lowConfidence && !classificationApplied && (
        <div className="mt-3 space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">What are you saving?</p>
          {suggestedType && (
            <p className="text-xs text-muted-foreground">Suggested: {suggestedType}</p>
          )}
          <label className="block text-sm">
            <span className="sr-only">Content type</span>
            <select
              aria-label="Content type"
              value={classificationChoice ?? suggestedType ?? 'bookmark'}
              onChange={(event) => setClassificationChoice(event.target.value as typeof classificationTypes[number])}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              {classificationTypes.map((type) => (
                <option key={type} value={type}>{type.replaceAll('-', ' ')}</option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => void handleConfirmClassification()}>
              Confirm
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setClassificationApplied(true)}>
              Skip
            </Button>
          </div>
          {classificationError && (
            <p className="text-sm text-destructive" role="alert">
              {classificationError}
            </p>
          )}
        </div>
      )}

      {!item ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Saved — loading tag suggestions…
        </p>
      ) : appliedNames ? (
        <div className="mt-3 space-y-2">
          <p className="flex items-center gap-2 text-sm text-success" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            Added tags: {appliedNames.join(', ')}
          </p>
          <Button type="button" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : suggestions.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No tag suggestions for this video. It is saved in your library.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <TagEditor
            assignedTags={assignedTags ?? []}
            suggestions={suggestions}
            suggestedKeys={selectedKeys}
            onSuggestedToggle={handleToggle}
            manualTags={manualTags}
            onManualTagsChange={setManualTags}
            compactSaveMode
          />
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={applying || (selectedKeys.length === 0 && manualTags.length === 0)}
              onClick={() => void handleAddSelected()}
            >
              {applying ? 'Adding…' : 'Add selected tags'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClose}>
              Skip
            </Button>
          </div>
          {applyError && (
            <p className="text-sm text-destructive" role="alert">
              {applyError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
