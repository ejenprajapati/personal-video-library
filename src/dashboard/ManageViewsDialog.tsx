import { useState } from 'react';
import { Eye, EyeOff, Pencil, Trash2, X } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  createSavedView,
  deleteSavedView,
  renameSavedView,
  setSavedViewVisible,
  updateSavedViewFilters,
} from '../db/services/savedViews';
import { useSavedViews } from '../hooks/useItems';
import type {
  Collection,
  Library,
  SavedView,
  SavedViewFilterConfig,
  Tag,
  WatchStatus,
} from '../types/entities';
import type { LibraryFilters, LibrarySort } from '../services/search/types';

interface SourceOption {
  key: string;
  name: string;
}

interface ManageViewsDialogProps {
  open: boolean;
  onClose: () => void;
  libraries: Library[];
  sources: SourceOption[];
  collections: Collection[];
  tags: Tag[];
  currentFilters: LibraryFilters;
  currentQuery: string;
  currentSort: LibrarySort;
  initialFromCurrent?: boolean;
  onViewDeleted?: (viewId: string) => void;
}

const SORT_OPTIONS: Array<{ value: LibrarySort; label: string }> = [
  { value: 'recently-added', label: 'Recently added' },
  { value: 'oldest-added', label: 'Oldest added' },
  { value: 'alphabetical', label: 'Alphabetical' },
  { value: 'recently-updated', label: 'Recently updated' },
];

const WATCH_STATUS_OPTIONS: Array<{ value: WatchStatus; label: string }> = [
  { value: 'want-to-watch', label: 'Want to watch' },
  { value: 'watching', label: 'Watching' },
  { value: 'completed', label: 'Completed' },
  { value: 'skipped', label: 'Skipped' },
];

function normaliseSort(value: SavedViewFilterConfig['sort']): LibrarySort {
  switch (value) {
    case 'oldest-added':
    case 'created-asc':
      return 'oldest-added';
    case 'alphabetical':
    case 'title-asc':
      return 'alphabetical';
    case 'recently-updated':
    case 'updated-desc':
      return 'recently-updated';
    case 'recently-added':
    case 'created-desc':
    default:
      return 'recently-added';
  }
}

function toDateInput(timestamp: number | undefined): string {
  return timestamp ? new Date(timestamp).toISOString().slice(0, 10) : '';
}

function filtersFromDashboard(
  filters: LibraryFilters,
  query: string,
  sort: LibrarySort,
): SavedViewFilterConfig {
  return {
    libraryId: filters.libraryId || undefined,
    sourceKey: filters.sourceKey || undefined,
    collectionId: filters.collectionId || undefined,
    tagId: filters.tagId || undefined,
    watchStatus: (filters.watchStatus as WatchStatus | undefined) || undefined,
    archived: filters.archived,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    query: query.trim() || undefined,
    sort,
  };
}

function describeViewFilters(
  filters: SavedViewFilterConfig,
  librariesById: Map<string, Library>,
  sourcesByKey: Map<string, SourceOption>,
  collectionsById: Map<string, Collection>,
  tagsById: Map<string, Tag>,
): string {
  const parts: string[] = [];
  if (filters.libraryId) {
    parts.push(`Library: ${librariesById.get(filters.libraryId)?.name ?? 'Library'}`);
  }
  if (filters.sourceKey) {
    parts.push(`Source: ${sourcesByKey.get(filters.sourceKey)?.name ?? filters.sourceKey}`);
  }
  if (filters.collectionId) {
    parts.push(
      `Collection: ${collectionsById.get(filters.collectionId)?.name ?? 'Collection'}`,
    );
  }
  if (filters.tagId) {
    parts.push(`Tag: ${tagsById.get(filters.tagId)?.name ?? 'Tag'}`);
  }
  if (filters.watchStatus) {
    parts.push(filters.watchStatus.replaceAll('-', ' '));
  }
  if (filters.archived === true) parts.push('archived');
  if (filters.archived === false) parts.push('active');
  if (filters.dateFrom) parts.push(`from ${toDateInput(filters.dateFrom)}`);
  if (filters.dateTo) parts.push(`to ${toDateInput(filters.dateTo)}`);
  if (filters.query) parts.push(`"${filters.query}"`);
  if (filters.sort) {
    parts.push(
      SORT_OPTIONS.find((option) => option.value === normaliseSort(filters.sort))?.label ??
        filters.sort,
    );
  }
  return parts.length > 0 ? parts.join(' · ') : 'All items';
}

export default function ManageViewsDialog({
  open,
  onClose,
  libraries,
  sources,
  collections,
  tags,
  currentFilters,
  currentQuery,
  currentSort,
  initialFromCurrent = false,
  onViewDeleted,
}: ManageViewsDialogProps) {
  const views = useSavedViews(true);
  const initialDraft = initialFromCurrent
    ? filtersFromDashboard(currentFilters, currentQuery, currentSort)
    : { sort: 'recently-added' as const };

  const [name, setName] = useState('');
  const [libraryId, setLibraryId] = useState(initialDraft.libraryId ?? '');
  const [sourceKey, setSourceKey] = useState(initialDraft.sourceKey ?? '');
  const [collectionId, setCollectionId] = useState(initialDraft.collectionId ?? '');
  const [tagId, setTagId] = useState(initialDraft.tagId ?? '');
  const [watchStatus, setWatchStatus] = useState<string>(initialDraft.watchStatus ?? '');
  const [archived, setArchived] = useState<'any' | 'active' | 'archived'>(
    initialDraft.archived === true
      ? 'archived'
      : initialDraft.archived === false
        ? 'active'
        : 'any',
  );
  const [dateFrom, setDateFrom] = useState(toDateInput(initialDraft.dateFrom));
  const [dateTo, setDateTo] = useState(toDateInput(initialDraft.dateTo));
  const [query, setQuery] = useState(initialDraft.query ?? '');
  const [sort, setSort] = useState<LibrarySort>(normaliseSort(initialDraft.sort));
  const [editingViewId, setEditingViewId] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'status'; text: string } | null>(null);

  if (!open) return null;

  const librariesById = new Map(libraries.map((library) => [library.id, library]));
  const sourcesByKey = new Map(sources.map((source) => [source.key, source]));
  const collectionsById = new Map(collections.map((collection) => [collection.id, collection]));
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));

  const buildFilters = (): SavedViewFilterConfig => ({
    ...(libraryId ? { libraryId } : {}),
    ...(sourceKey ? { sourceKey } : {}),
    ...(collectionId ? { collectionId } : {}),
    ...(tagId ? { tagId } : {}),
    ...(watchStatus ? { watchStatus: watchStatus as WatchStatus } : {}),
    ...(archived === 'any' ? {} : { archived: archived === 'archived' }),
    ...(dateFrom ? { dateFrom: new Date(`${dateFrom}T00:00:00`).getTime() } : {}),
    ...(dateTo ? { dateTo: new Date(`${dateTo}T23:59:59.999`).getTime() } : {}),
    ...(query.trim() ? { query: query.trim() } : {}),
    sort,
  });

  const resetForm = () => {
    setEditingViewId(null);
    setName('');
    setLibraryId('');
    setSourceKey('');
    setCollectionId('');
    setTagId('');
    setWatchStatus('');
    setArchived('any');
    setDateFrom('');
    setDateTo('');
    setQuery('');
    setSort('recently-added');
  };

  const loadViewIntoForm = (view: SavedView) => {
    setEditingViewId(view.id);
    setRenamingId(null);
    setDeletingId(null);
    setName(view.name);
    setLibraryId(view.filters.libraryId ?? '');
    setSourceKey(view.filters.sourceKey ?? '');
    setCollectionId(view.filters.collectionId ?? '');
    setTagId(view.filters.tagId ?? '');
    setWatchStatus(view.filters.watchStatus ?? '');
    setArchived(
      view.filters.archived === true
        ? 'archived'
        : view.filters.archived === false
          ? 'active'
          : 'any',
    );
    setDateFrom(toDateInput(view.filters.dateFrom));
    setDateTo(toDateInput(view.filters.dateTo));
    setQuery(view.filters.query ?? '');
    setSort(normaliseSort(view.filters.sort));
    setMessage(null);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'View operation failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const filters = buildFilters();
      if (editingViewId) {
        const current = views?.find((view) => view.id === editingViewId);
        if (current && current.name !== name.trim()) {
          await renameSavedView(editingViewId, name);
        }
        await updateSavedViewFilters(editingViewId, filters);
        setMessage({ kind: 'status', text: 'Saved view updated.' });
      } else {
        await createSavedView({ name, filters });
        setMessage({ kind: 'status', text: 'Custom view created.' });
      }
      resetForm();
    });
  };

  const handleRenameSubmit = (event: React.FormEvent, id: string) => {
    event.preventDefault();
    void run(async () => {
      await renameSavedView(id, renameValue);
      setRenamingId(null);
      setMessage({ kind: 'status', text: 'View renamed.' });
    });
  };

  const handleConfirmDelete = (id: string) => {
    void run(async () => {
      await deleteSavedView(id);
      setDeletingId(null);
      onViewDeleted?.(id);
      setMessage({ kind: 'status', text: 'Custom view deleted.' });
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
        aria-labelledby="manage-views-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="manage-views-title" className="text-lg font-semibold">
              Manage library views
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Saved views store filter configurations — never copies of your
              items.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close manage views"
            onClick={onClose}
            autoFocus
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {message && (
          <p
            role={message.kind === 'error' ? 'alert' : 'status'}
            className={
              message.kind === 'error'
                ? 'mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive'
                : 'mt-3 rounded-md border border-border bg-accent/40 px-3 py-2 text-xs text-foreground'
            }
          >
            {message.text}
          </p>
        )}

        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-3 rounded-md border border-border p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">
              {editingViewId ? 'Edit custom view' : 'Create custom view'}
            </h3>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const draft = filtersFromDashboard(currentFilters, currentQuery, currentSort);
                setLibraryId(draft.libraryId ?? '');
                setSourceKey(draft.sourceKey ?? '');
                setCollectionId(draft.collectionId ?? '');
                setTagId(draft.tagId ?? '');
                setWatchStatus(draft.watchStatus ?? '');
                setArchived(
                  draft.archived === true
                    ? 'archived'
                    : draft.archived === false
                      ? 'active'
                      : 'any',
                );
                setDateFrom(toDateInput(draft.dateFrom));
                setDateTo(toDateInput(draft.dateTo));
                setQuery(draft.query ?? '');
                setSort(normaliseSort(draft.sort));
              }}
            >
              Use current filters
            </Button>
          </div>

          <label className="block text-xs">
            <span className="mb-1 block font-medium text-muted-foreground">View name</span>
            <Input
              aria-label="View name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Unwatched YouTube Tutorials"
              required
            />
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Primary library
              </span>
              <select
                aria-label="View primary library"
                value={libraryId}
                onChange={(event) => setLibraryId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">All libraries</option>
                {libraries.map((library) => (
                  <option key={library.id} value={library.id}>
                    {library.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Source</span>
              <select
                aria-label="View source"
                value={sourceKey}
                onChange={(event) => setSourceKey(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">All sources</option>
                {sources.map((source) => (
                  <option key={source.key} value={source.key}>
                    {source.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Collection
              </span>
              <select
                aria-label="View collection"
                value={collectionId}
                onChange={(event) => setCollectionId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">All collections</option>
                {collections.map((collection) => (
                  <option key={collection.id} value={collection.id}>
                    {collection.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Tag</span>
              <select
                aria-label="View tag"
                value={tagId}
                onChange={(event) => setTagId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">All tags</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Watch status
              </span>
              <select
                aria-label="View watch status"
                value={watchStatus}
                onChange={(event) => setWatchStatus(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">Any status</option>
                {WATCH_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Archived</span>
              <select
                aria-label="View archived status"
                value={archived}
                onChange={(event) =>
                  setArchived(event.target.value as 'any' | 'active' | 'archived')
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="any">Any</option>
                <option value="active">Active only</option>
                <option value="archived">Archived only</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Date from
              </span>
              <Input
                aria-label="View date from"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
              />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Date to</span>
              <Input
                aria-label="View date to"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
              />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Search query
              </span>
              <Input
                aria-label="View search query"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Optional keywords"
              />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Sorting</span>
              <select
                aria-label="View sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as LibrarySort)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            {editingViewId && (
              <Button type="button" size="sm" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
            <Button type="submit" size="sm" disabled={busy}>
              {editingViewId ? 'Update view' : 'Save view'}
            </Button>
          </div>
        </form>

        <section aria-label="Saved views list" className="mt-4 space-y-2">
          <h3 className="text-sm font-medium">All views</h3>
          {views === undefined ? (
            <p className="text-xs text-muted-foreground">Loading views…</p>
          ) : (
            <ul className="space-y-2">
              {views.map((view) => (
                <li key={view.id} className="rounded-md border border-border p-3 text-sm">
                  {renamingId === view.id ? (
                    <form
                      onSubmit={(event) => handleRenameSubmit(event, view.id)}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <Input
                        aria-label="Rename view"
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        className="flex-1"
                        autoFocus
                        required
                      />
                      <Button type="submit" size="sm" disabled={busy}>
                        Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRenamingId(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{view.name}</span>
                          <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] text-accent-foreground">
                            {view.kind === 'system' ? 'System' : 'Custom'}
                          </span>
                          {!view.visible && (
                            <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              Hidden
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {describeViewFilters(
                            view.filters,
                            librariesById,
                            sourcesByKey,
                            collectionsById,
                            tagsById,
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {view.kind === 'system' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 px-2 text-xs"
                            disabled={busy}
                            aria-label={
                              view.visible ? `Hide ${view.name}` : `Restore ${view.name}`
                            }
                            onClick={() =>
                              void run(() =>
                                setSavedViewVisible(view.id, !view.visible).then(
                                  () => undefined,
                                ),
                              )
                            }
                          >
                            {view.visible ? (
                              <>
                                <EyeOff className="size-3.5" aria-hidden /> Hide
                              </>
                            ) : (
                              <>
                                <Eye className="size-3.5" aria-hidden /> Restore
                              </>
                            )}
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 px-2 text-xs"
                              disabled={busy}
                              aria-label={`Edit filters for ${view.name}`}
                              onClick={() => loadViewIntoForm(view)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              disabled={busy}
                              aria-label={`Rename ${view.name}`}
                              title="Rename"
                              onClick={() => {
                                setDeletingId(null);
                                setRenamingId(view.id);
                                setRenameValue(view.name);
                              }}
                            >
                              <Pencil className="size-4" aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="mutedDestructive"
                              className="size-8"
                              disabled={busy}
                              aria-label={`Delete ${view.name}`}
                              title="Delete"
                              onClick={() => {
                                setRenamingId(null);
                                setDeletingId(view.id);
                              }}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {deletingId === view.id && (
                    <div
                      role="alertdialog"
                      aria-label={`Confirm delete ${view.name}`}
                      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive-muted-border bg-destructive-muted-bg/40 p-3 text-xs"
                    >
                      <p className="text-foreground">
                        Delete view &ldquo;{view.name}&rdquo;? No saved items will be
                        deleted.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDeletingId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="mutedDestructive"
                          disabled={busy}
                          onClick={() => handleConfirmDelete(view.id)}
                        >
                          Delete view
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
