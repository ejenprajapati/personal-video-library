import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  useCollectionIdsForItem,
  useCollectionsWithCounts,
  usePreferences,
  useSeriesList,
  useTagsForItem,
} from '../hooks/useItems';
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
export default function OrganizePanel({ item }: { item: SavedItem }) {
  const assignedTags = useTagsForItem(item.id);
  const collectionIds = useCollectionIdsForItem(item.id);
  const collections = useCollectionsWithCounts();
  const seriesList = useSeriesList();
  const preferences = usePreferences();

  const [tagInput, setTagInput] = useState('');
  const [dismissed, setDismissed] = useState<string[]>([]);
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
    }).filter((tag) => !dismissed.includes(normaliseNameKey(tag)));
  }, [item, assignedTags, preferences, dismissed]);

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

  const handleAddTag = (event: React.FormEvent) => {
    event.preventDefault();
    const name = tagInput.trim();
    if (!name) return;
    void run(async () => {
      await assignTagByName(item.id, name, 'manual');
      setTagInput('');
    });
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
    <div className="mt-3 space-y-4 border-t border-border pt-3 text-sm">
      <section aria-label="Tags">
        <h4 className="font-medium">Tags</h4>
        {assignedTags === undefined ? (
          <p className="text-muted-foreground">Loading tags…</p>
        ) : (
          <>
            {assignedTags.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {assignedTags.map((tag) => (
                  <span
                    key={tag.id}
                    className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs"
                  >
                    {tag.name}
                    <button
                      type="button"
                      aria-label={`Remove tag ${tag.name}`}
                      onClick={() =>
                        void run(() => removeTagFromItem(item.id, tag.id))
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {suggestions.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-muted-foreground">Suggested</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {suggestions.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs"
                    >
                      <button
                        type="button"
                        aria-label={`Accept suggestion ${tag}`}
                        onClick={() =>
                          void run(async () => {
                            await assignTagByName(item.id, tag, 'suggested');
                          })
                        }
                        className="inline-flex items-center gap-0.5 font-medium"
                      >
                        <Plus className="size-3" aria-hidden />
                        {tag}
                      </button>
                      <button
                        type="button"
                        aria-label={`Dismiss suggestion ${tag}`}
                        onClick={() =>
                          setDismissed((current) => [
                            ...current,
                            normaliseNameKey(tag),
                          ])
                        }
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <form onSubmit={handleAddTag} className="mt-2 flex gap-2">
              <Input
                value={tagInput}
                onChange={(event) => setTagInput(event.target.value)}
                placeholder="Add a tag…"
                aria-label="New tag"
              />
              <Button type="submit" size="sm" variant="outline">
                Add
              </Button>
            </form>
          </>
        )}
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
  );
}
