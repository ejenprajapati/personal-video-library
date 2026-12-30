import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, X } from 'lucide-react';
import { Button } from '../components/ui/button';
import TagEditor, { type PendingManualTag } from '../components/TagEditor';
import { useItem, useLibraries, usePreferences } from '../hooks/useItems';
import { tagsForItem, assignTagByName } from '../db/services/tags';
import { assignItemToLibrary } from '../db/services/items';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import { builtinLibraryIdForType } from '../db/defaultLibraries';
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
  const libraries = useLibraries(true);
  const assignedTags = useLiveQuery(() => tagsForItem(itemId), [itemId]);
  const [selectedState, setSelectedState] = useState<string[] | null>(null);
  const [appliedNames, setAppliedNames] = useState<string[] | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [libraryChoice, setLibraryChoice] = useState<string | null>(null);
  const [libraryStatus, setLibraryStatus] = useState<string | null>(null);
  const [classificationApplied, setClassificationApplied] = useState(false);
  const [classificationError, setClassificationError] = useState<string | null>(null);
  const [manualTags, setManualTags] = useState<PendingManualTag[]>([]);

  useEffect(() => {
    void ensureDefaultLibrariesAndViews().catch(() => undefined);
  }, []);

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
  const currentLibraryId = item
    ? item.libraryId ?? builtinLibraryIdForType(item.contentType)
    : 'library-bookmark';
  const libraryOptions =
    libraries && libraries.length > 0
      ? libraries
      : (['video', 'movie', 'tv-series', 'anime', 'playlist', 'bookmark'] as const).map(
          (builtinType) => ({
            id: builtinLibraryIdForType(builtinType),
            name: builtinType.replaceAll('-', ' '),
            builtinType,
          }),
        );
  const suggestedLibraryName =
    libraryOptions.find((option) => option.id === currentLibraryId)?.name ?? 'Bookmarks';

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

  const handleConfirmLibrary = async () => {
    if (!item) return;
    setClassificationError(null);
    setLibraryStatus(null);
    // Untouched select means "accept the suggested library" — the effective
    // choice must mirror the displayed select value, not the raw state.
    const effectiveLibraryId = libraryChoice ?? currentLibraryId;
    const target = libraryOptions.find((option) => option.id === effectiveLibraryId);
    const incompatible = Boolean(
      item.seriesId &&
        target &&
        target.builtinType !== 'tv-series' &&
        target.builtinType !== 'anime',
    );
    if (
      incompatible &&
      !window.confirm(
        'This item belongs to a series. Moving it to this library will detach it from the series. Continue?',
      )
    ) {
      setClassificationError(
        'Library not changed. The item and its series relationship were preserved.',
      );
      return;
    }
    try {
      await ensureDefaultLibrariesAndViews();
      await assignItemToLibrary(item.id, effectiveLibraryId, incompatible);
      setClassificationApplied(true);
      setLibraryStatus(`Saved to ${target?.name ?? 'selected library'}.`);
    } catch {
      setClassificationError(
        'Library could not be changed. The saved item remains in your library.',
      );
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

      {item && lowConfidence && !classificationApplied && (
        <div className="mt-3 space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">Choose a library for this item</p>
          <p className="text-xs text-muted-foreground">Suggested: {suggestedLibraryName}</p>
          <label className="block text-sm">
            <span className="sr-only">Primary library</span>
            <select
              aria-label="Primary library"
              value={libraryChoice ?? currentLibraryId}
              onChange={(event) => setLibraryChoice(event.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              {libraryOptions.map((library) => (
                <option key={library.id} value={library.id}>
                  {library.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => void handleConfirmLibrary()}>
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

      {item && !lowConfidence && (
        <div className="mt-3 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Primary library"
              value={libraryChoice ?? currentLibraryId}
              onChange={(event) => setLibraryChoice(event.target.value)}
              className="h-8 min-w-44 rounded-md border border-input bg-background px-2 text-xs"
            >
              {libraryOptions.map((library) => (
                <option key={library.id} value={library.id}>
                  {library.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!libraryChoice || libraryChoice === currentLibraryId}
              onClick={() => void handleConfirmLibrary()}
            >
              Move to library
            </Button>
          </div>
          {classificationError && (
            <p className="text-xs text-destructive" role="alert">
              {classificationError}
            </p>
          )}
        </div>
      )}

      {libraryStatus && (
        <p className="mt-2 flex items-center gap-2 text-xs text-success" role="status">
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
          {libraryStatus}
        </p>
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
