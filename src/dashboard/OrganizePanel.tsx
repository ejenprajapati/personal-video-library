import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import TagEditor from '../components/TagEditor';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  useCollectionIdsForItem,
  useCollectionsWithCounts,
  useLibraries,
  usePreferences,
  useSeriesList,
  useTagsForItem,
} from '../hooks/useItems';
import { assignItemToLibrary } from '../db/services/items';
import { builtinLibraryIdForType } from '../db/defaultLibraries';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import { setItemCollection } from '../db/services/collections';
import { attachItemToSeries, createSeries } from '../db/services/series';
import { assignTagByName, removeTagFromItem } from '../db/services/tags';
import { suggestTags } from '../services/tags/suggestTags';
import type { SavedItem } from '../types/entities';
import { normaliseNameKey } from '../utils/text';

/**
 * Minimal Phase 2 organization panel for one item: manual + suggested tags
 * (accept/dismiss), collection membership checkboxes, and series attach
 * with season/episode numbers. Full polish is Phase 3.
 */
interface OrganizeDialogProps {
  item: SavedItem;
  open: boolean;
  onClose: () => void;
}

export default function OrganizeDialog({ item, open, onClose }: OrganizeDialogProps) {
  const assignedTags = useTagsForItem(item.id);
  const collectionIds = useCollectionIdsForItem(item.id);
  const collections = useCollectionsWithCounts();
  const seriesList = useSeriesList();
  const preferences = usePreferences();
  const libraries = useLibraries(true);
  const currentLibraryId =
    item.libraryId ?? builtinLibraryIdForType(item.contentType);
  const currentLibraryName =
    libraries?.find((library) => library.id === currentLibraryId)?.name ??
    (item.contentType === 'other' ? 'bookmark' : item.contentType);
  const [librarySelection, setLibrarySelection] = useState(currentLibraryId);

  useEffect(() => {
    void ensureDefaultLibrariesAndViews().catch(() => undefined);
  }, []);

  const [seriesSelection, setSeriesSelection] = useState(item.seriesId ?? '');
  const [seasonInput, setSeasonInput] = useState(
    item.seasonNumber !== undefined ? String(item.seasonNumber) : '',
  );
  const [episodeInput, setEpisodeInput] = useState(
    item.episodeNumber !== undefined ? String(item.episodeNumber) : '',
  );
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [panelMessage, setPanelMessage] = useState<string | null>(null);

  // The parent keys this panel by item.id, so per-item local state
  // (dismissed suggestions, series inputs) resets cleanly per item without
  // effect-based synchronisation.
  const suggestions = useMemo(() => {
    if (!assignedTags || preferences?.smartTagsEnabled === false) return [];
    return suggestTags({
      title: item.title,
      description: item.description,
      creator: item.creator,
      sourceName: item.sourceName,
      contentType: item.contentType,
      existingTagNames: assignedTags.map((tag) => tag.name),
    });
  }, [item, assignedTags, preferences]);

  const parseOptionalInt = (value: string, label: string): number | undefined => {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new Error(`${label} must be a whole number >= 0.`);
    }
    return parsed;
  };

  const run = async (action: () => Promise<void>) => {
    setPanelMessage(null);
    try {
      await action();
    } catch (error) {
      setPanelMessage(error instanceof Error ? error.message : 'Operation failed.');
    }
  };

  const handleApplySeries = () => {
    void run(async () => {
      const seasonNumber = parseOptionalInt(seasonInput, 'Season');
      const episodeNumber = parseOptionalInt(episodeInput, 'Episode');
      await attachItemToSeries(item.id, seriesSelection || null, {
        seasonNumber,
        episodeNumber,
      });
    });
  };

  if (!open) return null;

  const handleCreateSeries = () => {
    void run(async () => {
      const title = newSeriesTitle.trim();
      if (!title) throw new Error('Series title is required.');
      const seasonNumber = parseOptionalInt(seasonInput, 'Season');
      const episodeNumber = parseOptionalInt(episodeInput, 'Episode');
      const series = await createSeries({
        title,
        thumbnailUrl: item.thumbnailUrl,
        sourceKey: item.sourceKey,
        sourceName: item.sourceName,
        sourceHostname: item.sourceHostname,
        contentType: item.contentType === 'anime' ? 'anime' : 'tv-series',
      });
      await attachItemToSeries(item.id, series.id, { seasonNumber, episodeNumber });
      setNewSeriesTitle('');
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Organize ${item.title}`}
      tabIndex={-1}
      className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-lg"
    >
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="line-clamp-2 text-lg font-semibold">{item.title}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {item.sourceName} · {currentLibraryName}
        </p>
      </div>
      <button
        type="button"
        aria-label="Close organize dialog"
        onClick={onClose}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        autoFocus
      >
        <X className="size-5" aria-hidden />
      </button>
    </div>
    <div className="mt-4 space-y-4 border-t border-border pt-3 text-sm">
      <section aria-label="Tags">
        <h4 className="font-medium">Tags</h4>
        {assignedTags === undefined ? (
          <p className="text-muted-foreground">Loading tags…</p>
        ) : (
          <TagEditor
            assignedTags={assignedTags}
            suggestions={suggestions}
            suggestedKeys={suggestions.map((tag) => normaliseNameKey(tag))}
            onSuggestedToggle={(tag) =>
              void run(async () => {
                await assignTagByName(item.id, tag, 'suggested');
              })
            }
            onManualTagsChange={(pending) => {
              for (const tag of pending) {
                void run(async () => {
                  await assignTagByName(item.id, tag.name, 'manual');
                });
              }
            }}
            onRemoveAssignedTag={(tag) =>
              void run(() => removeTagFromItem(item.id, tag.id))
            }
          />
        )}
      </section>

      <section aria-label="Primary library">
        <h4 className="font-medium">Library</h4>
        <div className="mt-1 flex gap-2">
          <select
            aria-label="Primary library"
            value={librarySelection}
            onChange={(event) => setLibrarySelection(event.target.value)}
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
          >
            {(libraries ?? []).map((library) => (
              <option key={library.id} value={library.id}>
                {library.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!libraries || libraries.length === 0}
            onClick={() =>
              void run(async () => {
                const target = (libraries ?? []).find(
                  (library) => library.id === librarySelection,
                );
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
                  setPanelMessage(
                    'Library change cancelled. The item and its series relationship were preserved.',
                  );
                  return;
                }
                await assignItemToLibrary(item.id, librarySelection, incompatible);
              })
            }
          >
            Apply library
          </Button>
        </div>
      </section>

      <section aria-label="Collections">
        <h4 className="font-medium">Collections</h4>
        {collections === undefined || collectionIds === undefined ? (
          <p className="text-muted-foreground">Loading collections…</p>
        ) : collections.length === 0 ? (
          <p className="text-muted-foreground">No collections yet — create one in the sidebar.</p>
        ) : (
          <div className="mt-1 space-y-1">
            {collections.map((collection) => (
              <label key={collection.id} className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={collectionIds.includes(collection.id)}
                  onChange={(event) =>
                    void run(() =>
                      setItemCollection(item.id, collection.id, event.target.checked),
                    )
                  }
                />
                {collection.name}
              </label>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Series">
        <h4 className="font-medium">Series</h4>
        <div className="mt-1 space-y-2">
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">Series</span>
            <select
              value={seriesSelection}
              onChange={(event) => setSeriesSelection(event.target.value)}
              className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
              aria-label="Series"
            >
              <option value="">Standalone (no series)</option>
              {(seriesList ?? []).map((series) => (
                <option key={series.id} value={series.id}>
                  {series.title}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <Input
              value={seasonInput}
              onChange={(event) => setSeasonInput(event.target.value)}
              placeholder="Season"
              aria-label="Season number"
              inputMode="numeric"
            />
            <Input
              value={episodeInput}
              onChange={(event) => setEpisodeInput(event.target.value)}
              placeholder="Episode"
              aria-label="Episode number"
              inputMode="numeric"
            />
            <Button type="button" size="sm" variant="outline" onClick={handleApplySeries}>
              Apply
            </Button>
          </div>
          <div className="flex gap-2">
            <Input
              value={newSeriesTitle}
              onChange={(event) => setNewSeriesTitle(event.target.value)}
              placeholder="New series title"
              aria-label="New series title"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleCreateSeries}
            >
              Create series here
            </Button>
          </div>
        </div>
      </section>

      {panelMessage && (
        <p className="text-destructive" role="alert">
          {panelMessage}
        </p>
      )}
    </div>
    </div>
    </div>
  );
}
