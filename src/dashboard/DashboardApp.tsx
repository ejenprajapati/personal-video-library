import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
} from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Folder,
  Globe,
  LayoutGrid,
  Link2,
  Menu,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import OrganizePanel from './OrganizePanel';
import ThemeSelector from '../components/ThemeSelector';
import { useApplyTheme } from '../hooks/useTheme';
import type { ThemePreference } from '../types/entities';
import SaveTaggingBanner from './SaveTaggingBanner';
import ItemThumbnail from '../components/ItemThumbnail';
import {
  useAllItems,
  useCollectionAssignments,
  useCollectionsWithCounts,
  usePreferences,
  useSeriesEpisodes,
  useSeriesList,
  useTagAssignments,
} from '../hooks/useItems';
import {
  COMPACT_BAND_MEDIA_QUERY,
  DESKTOP_MEDIA_QUERY,
  useMediaQuery,
} from '../hooks/useMediaQuery';
import { updatePreferences } from '../db/services/preferences';
import {
  createCollection,
  deleteCollection,
  renameCollection,
} from '../db/services/collections';
import { deleteItem, deleteItems, saveManualUrl } from '../db/services/items';
import { createSeries, deleteSeries } from '../db/services/series';
import { computeSeriesProgress } from '../services/series/progress';
import { parseHttpUrl } from '../utils/url';
import { cn } from '../utils/cn';

type Selection =
  | { kind: 'all' }
  | { kind: 'source'; key: string }
  | { kind: 'collection'; id: string }
  | { kind: 'series'; id: string };

type FormMessage =
  | { kind: 'saved' | 'duplicate'; itemId: string }
  | { kind: 'error'; message: string };

function initialParam(name: string): string | null {
  return new URLSearchParams(globalThis.location.search).get(name);
}

export default function DashboardApp() {
  const items = useAllItems();
  const collections = useCollectionsWithCounts();
  const seriesList = useSeriesList();
  const tagAssignments = useTagAssignments();
  const collectionAssignments = useCollectionAssignments();
  const preferences = usePreferences();
  const { preference: themePreference } = useApplyTheme();
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);
  const inCompactBand = useMediaQuery(COMPACT_BAND_MEDIA_QUERY);
  // Desktop collapse: explicit persisted preference wins; when unset,
  // auto-compact only in the 1024–1279px band (Phase 2.1.1 Task B §D).
  const effectiveCollapsed =
    preferences?.sidebarCollapsed ?? (isDesktop && inCompactBand);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerVisible = drawerOpen && !isDesktop;
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const [railTooltip, setRailTooltip] = useState<{
    label: string;
    left: number;
    top: number;
  } | null>(null);

  // Mobile drawer: Escape closes + restores focus; body scroll locked
  // while open (subscription effect — cleanup restores both).
  useEffect(() => {
    if (!drawerVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        hamburgerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerVisible]);

  const [selection, setSelection] = useState<Selection>({ kind: 'all' });
  const selectedSeriesId = selection.kind === 'series' ? selection.id : null;
  const seriesEpisodes = useSeriesEpisodes(selectedSeriesId);
  const selectedSeries =
    seriesList?.find((series) => series.id === selectedSeriesId) ?? null;

  const [focusedItemId, setFocusedItemId] = useState<string | null>(() =>
    initialParam('itemId'),
  );
  const [saveError, setSaveError] = useState<string | null>(() =>
    initialParam('saveError'),
  );
  // Keyboard-shortcut save deep link: ?itemId=<id>&tagging=1 opens the
  // save-time tagging banner for the just-saved item (Phase 2.1.1).
  const [taggingItemId, setTaggingItemId] = useState<string | null>(() =>
    initialParam('tagging') === '1' ? initialParam('itemId') : null,
  );
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [formMessage, setFormMessage] = useState<FormMessage | null>(null);
  const [savingManual, setSavingManual] = useState(false);
  const [sidebarMessage, setSidebarMessage] = useState<string | null>(null);

  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [creatingSeries, setCreatingSeries] = useState(false);
  const [newSeriesName, setNewSeriesName] = useState('');

  // Bulk-selection state is scoped to the current section: switching
  // sections derives an empty selection (no effect-based reset needed),
  // so a previous section's selection can never apply elsewhere.
  const bulkScopeKey = JSON.stringify(selection);
  const [bulkState, setBulkState] = useState<{
    scope: string;
    active: boolean;
    ids: string[];
  }>({ scope: '', active: false, ids: [] });
  const bulkActive = bulkState.scope === bulkScopeKey && bulkState.active;
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Focus/error deep links are consumed once, then cleaned from the URL.
  useEffect(() => {
    if (initialParam('itemId') || initialParam('saveError') || initialParam('tagging')) {
      const cleaned = new URL(globalThis.location.href);
      cleaned.searchParams.delete('itemId');
      cleaned.searchParams.delete('saveError');
      cleaned.searchParams.delete('tagging');
      globalThis.history.replaceState(null, '', cleaned.toString());
    }
  }, []);

  const sources = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const item of items ?? []) {
      const entry = map.get(item.sourceKey) ?? { name: item.sourceName, count: 0 };
      entry.count += 1;
      map.set(item.sourceKey, entry);
    }
    return [...map.entries()]
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const tagsByItem = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const assignment of tagAssignments ?? []) {
      const list = map.get(assignment.itemId) ?? [];
      list.push(assignment.tag.name);
      map.set(assignment.itemId, list);
    }
    return map;
  }, [tagAssignments]);

  const collectionsByItem = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const assignment of collectionAssignments ?? []) {
      const list = map.get(assignment.itemId) ?? [];
      list.push(assignment.collection.name);
      map.set(assignment.itemId, list);
    }
    return map;
  }, [collectionAssignments]);

  const collectionItemIds = useMemo(() => {
    const set = new Set<string>();
    if (selection.kind === 'collection') {
      for (const assignment of collectionAssignments ?? []) {
        if (assignment.collection.id === selection.id) set.add(assignment.itemId);
      }
    }
    return set;
  }, [collectionAssignments, selection]);

  const visibleItems = useMemo(() => {
    if (selection.kind === 'series') return seriesEpisodes ?? [];
    const all = items ?? [];
    if (selection.kind === 'source') {
      return all.filter((item) => item.sourceKey === selection.key);
    }
    if (selection.kind === 'collection') {
      return all.filter((item) => collectionItemIds.has(item.id));
    }
    return all;
  }, [items, selection, collectionItemIds, seriesEpisodes]);

  const visibleIds = useMemo(() => visibleItems.map((item) => item.id), [visibleItems]);
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds]);
  // Prune stale IDs (deleted elsewhere) by construction.
  const selectedVisibleIds = (bulkState.scope === bulkScopeKey ? bulkState.ids : []).filter(
    (id) => visibleIdSet.has(id),
  );
  const selectedIdSet = useMemo(() => new Set(selectedVisibleIds), [selectedVisibleIds]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id));

  const isLoading =
    items === undefined ||
    (selection.kind === 'series' && seriesEpisodes === undefined);

  const heading = useMemo(() => {
    if (selection.kind === 'source') {
      return sources.find((s) => s.key === selection.key)?.name ?? 'Saved';
    }
    if (selection.kind === 'collection') {
      return (
        collections?.find((c) => c.id === selection.id)?.name ?? 'Collection'
      );
    }
    if (selection.kind === 'series') return selectedSeries?.title ?? 'Series';
    return 'All Saved';
  }, [selection, sources, collections, selectedSeries]);

  const progress = useMemo(
    () => (selection.kind === 'series' ? computeSeriesProgress(visibleItems) : null),
    [selection, visibleItems],
  );

  const handleManualSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormMessage(null);
    if (!parseHttpUrl(manualUrl)) {
      setFormMessage({ kind: 'error', message: 'Please enter a valid http/https URL.' });
      return;
    }
    setSavingManual(true);
    try {
      const result = await saveManualUrl({
        url: manualUrl,
        title: manualTitle || undefined,
      });
      setFormMessage({ kind: result.status, itemId: result.itemId });
      setFocusedItemId(result.itemId);
      // Save-time tagging where practical: open the Organize panel so
      // smart-tag suggestions are immediately accept/rejectable. The item
      // is already persisted — closing/skipping changes nothing saved.
      setExpandedItemId(result.itemId);
      // From the mobile drawer, close it so the saved item is visible.
      setDrawerOpen(false);
      setManualUrl('');
      setManualTitle('');
    } catch {
      setFormMessage({
        kind: 'error',
        message: 'This URL could not be saved. Please try again.',
      });
    } finally {
      setSavingManual(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!globalThis.confirm(`Delete "${title}" from your library?`)) return;
    await deleteItem(id).catch(() => undefined);
  };

  const setBulkActive = (active: boolean) => {
    setConfirmBulkDelete(false);
    setBulkState((current) => ({
      scope: bulkScopeKey,
      active,
      ids: active && current.scope === bulkScopeKey ? current.ids : [],
    }));
  };

  const toggleItemSelection = (id: string) => {
    setBulkState((current) => {
      const baseIds = current.scope === bulkScopeKey ? current.ids : [];
      const nextIds = baseIds.includes(id)
        ? baseIds.filter((existing) => existing !== id)
        : [...baseIds, id];
      return { scope: bulkScopeKey, active: true, ids: nextIds };
    });
  };

  const toggleSelectAll = () => {
    setBulkState({
      scope: bulkScopeKey,
      active: true,
      ids: allVisibleSelected ? [] : [...visibleIds],
    });
  };

  const handleConfirmBulkDelete = async () => {
    const idsToDelete = selectedVisibleIds;
    setConfirmBulkDelete(false);
    await deleteItems(idsToDelete).catch(() => undefined);
    if (expandedItemId && idsToDelete.includes(expandedItemId)) {
      setExpandedItemId(null);
    }
    setBulkState({ scope: bulkScopeKey, active: false, ids: [] });
  };

  const sidebarRun = async (action: () => Promise<void>) => {
    setSidebarMessage(null);
    try {
      await action();
    } catch (error) {
      setSidebarMessage(error instanceof Error ? error.message : 'Operation failed.');
    }
  };

  const handleCreateCollection = (event: React.FormEvent) => {
    event.preventDefault();
    void sidebarRun(async () => {
      await createCollection(newCollectionName);
      setNewCollectionName('');
      setCreatingCollection(false);
      // Deliberately stay on the current view: auto-selecting the new
      // (empty) collection would hide the item being organized.
    });
  };

  const handleCreateSeries = (event: React.FormEvent) => {
    event.preventDefault();
    void sidebarRun(async () => {
      const created = await createSeries({ title: newSeriesName });
      setNewSeriesName('');
      setCreatingSeries(false);
      setSelection({ kind: 'series', id: created.id });
    });
  };

  const navButtonClass = (active: boolean, collapsed = false) =>
    cn(
      'flex w-full items-center rounded-md py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      collapsed ? 'group relative justify-center px-2' : 'justify-between px-3',
      active && 'bg-accent font-medium',
    );

  const setSidebarPreference = (collapsed: boolean) => {
    void updatePreferences({ sidebarCollapsed: collapsed }).catch(() => undefined);
  };
  const toggleSidebar = () => setSidebarPreference(!effectiveCollapsed);
  const setThemePreference = (theme: ThemePreference) => {
    void updatePreferences({ theme }).catch(() => undefined);
  };
  const handleNavigate = (next: Selection) => {
    setSelection(next);
    setDrawerOpen(false);
  };
  const closeDrawerWithFocus = () => {
    setDrawerOpen(false);
    hamburgerRef.current?.focus();
  };
  // Fixed-position rail tooltips (Phase 2.2 refinement): absolute tooltips
  // inside the rail get clipped by its scroll container; a fixed layer
  // anchored to the hovered/focused control's rect never clips.
  const showRailTooltip = (
    event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>,
    label: string,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setRailTooltip({ label, left: rect.right + 8, top: rect.top + rect.height / 2 });
  };
  const railTooltipProps = (collapsed: boolean, label: string) =>
    collapsed
      ? {
          onMouseEnter: (event: MouseEvent<HTMLElement>) => showRailTooltip(event, label),
          onMouseLeave: () => setRailTooltip(null),
          onFocus: (event: FocusEvent<HTMLElement>) => showRailTooltip(event, label),
          onBlur: () => setRailTooltip(null),
        }
      : {};

  const sidebarContent = (collapsed: boolean, inDrawer: boolean) => (
    <>
        <div
          className={cn(
            'flex items-center gap-2',
            collapsed ? 'justify-center pb-1' : 'justify-between',
          )}
        >
          {!collapsed && (
            <h1 className="text-lg font-semibold">Personal Video Library</h1>
          )}
          {collapsed && <span className="sr-only">Personal Video Library</span>}
          {inDrawer ? (
            <button
              type="button"
              aria-label="Close navigation"
              autoFocus
              onClick={closeDrawerWithFocus}
              className="rounded-md p-1.5 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-5" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-md p-1.5 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-5" aria-hidden />
              ) : (
                <PanelLeftClose className="size-5" aria-hidden />
              )}
            </button>
          )}
        </div>

        <div
          className={cn(
            collapsed
              ? 'mt-2 mb-2 flex justify-center'
              : 'mt-3 mb-2',
          )}
        >
          <ThemeSelector
            value={themePreference}
            onChange={setThemePreference}
            collapsed={collapsed}
          />
        </div>

        <nav
          aria-label="Library"
          className={collapsed ? 'mt-2 space-y-5' : 'mt-4 space-y-4'}
        >
          <div>
            <button
              type="button"
              onClick={() => handleNavigate({ kind: 'all' })}
              aria-current={selection.kind === 'all' ? 'page' : undefined}
              aria-label={collapsed ? 'All Saved' : undefined}
              className={navButtonClass(selection.kind === 'all', collapsed)}
              {...railTooltipProps(collapsed, 'All Saved')}
            >
              <LayoutGrid className="size-5 shrink-0" aria-hidden />
              {!collapsed && (
                <>
                  <span>All Saved</span>
                  <span className="text-xs text-muted-foreground">{items?.length ?? 0}</span>
                </>
              )}
            </button>
          </div>

          <div>
            {!collapsed && (
              <h2 className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Sources
              </h2>
            )}
            {sources.map((source) => (
              <button
                key={source.key}
                type="button"
                onClick={() => handleNavigate({ kind: 'source', key: source.key })}
                aria-current={
                  selection.kind === 'source' && selection.key === source.key
                    ? 'page'
                    : undefined
                }
                aria-label={collapsed ? source.name : undefined}
                className={navButtonClass(
                  selection.kind === 'source' && selection.key === source.key,
                  collapsed,
                )}
                {...railTooltipProps(collapsed, source.name)}
              >
                {source.key === 'youtube' ? (
                  <MonitorPlay className="size-5 shrink-0" aria-hidden />
                ) : (
                  <Globe className="size-5 shrink-0" aria-hidden />
                )}
                {!collapsed && (
                  <>
                    <span>{source.name}</span>
                    <span className="text-xs text-muted-foreground">{source.count}</span>
                  </>
                )}
              </button>
            ))}
          </div>

          <div>
            {!collapsed && (
              <div className="flex items-center justify-between px-3 pb-1">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Collections
                </h2>
                <button
                  type="button"
                  aria-label="Create collection"
                  onClick={() => setCreatingCollection((value) => !value)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              </div>
            )}
            {creatingCollection && !collapsed && (
              <form onSubmit={handleCreateCollection} className="flex gap-1 px-3 pb-2">
                <Input
                  value={newCollectionName}
                  onChange={(event) => setNewCollectionName(event.target.value)}
                  placeholder="Collection name"
                  aria-label="Collection name"
                  autoFocus
                />
                <Button type="submit" size="sm">
                  Add
                </Button>
              </form>
            )}
            {(collections ?? []).map((collection) => (
              <div key={collection.id} className="group flex items-center">
                {renamingCollectionId === collection.id ? (
                  <form
                    className="flex flex-1 gap-1 px-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sidebarRun(async () => {
                        await renameCollection(collection.id, renameValue);
                        setRenamingCollectionId(null);
                      });
                    }}
                  >
                    <Input
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      aria-label="Rename collection"
                      autoFocus
                    />
                    <Button type="submit" size="sm">
                      Save
                    </Button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        handleNavigate({ kind: 'collection', id: collection.id })
                      }
                      aria-current={
                        selection.kind === 'collection' && selection.id === collection.id
                          ? 'page'
                          : undefined
                      }
                      aria-label={collapsed ? collection.name : undefined}
                      className={cn(
                        navButtonClass(
                          selection.kind === 'collection' && selection.id === collection.id,
                          collapsed,
                        ),
                        'flex-1',
                      )}
                      {...railTooltipProps(collapsed, collection.name)}
                    >
                      <Folder className="size-5 shrink-0" aria-hidden />
                      {!collapsed && (
                        <>
                          <span>{collection.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {collection.itemCount}
                          </span>
                        </>
                      )}
                    </button>
                    {!collapsed && (
                    <button
                      type="button"
                      aria-label={`Rename ${collection.name}`}
                      className="px-1 text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setRenamingCollectionId(collection.id);
                        setRenameValue(collection.name);
                      }}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                    )}
                    {!collapsed && (
                    <button
                      type="button"
                      aria-label={`Delete collection ${collection.name}`}
                      className="px-1 text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        void sidebarRun(async () => {
                          if (
                            !globalThis.confirm(
                              `Delete collection "${collection.name}"? Saved items are kept.`,
                            )
                          ) {
                            return;
                          }
                          await deleteCollection(collection.id);
                          if (
                            selection.kind === 'collection' &&
                            selection.id === collection.id
                          ) {
                            setSelection({ kind: 'all' });
                          }
                        })
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          <div>
            {!collapsed && (
              <div className="flex items-center justify-between px-3 pb-1">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Series
                </h2>
                <button
                  type="button"
                  aria-label="Create series"
                  onClick={() => setCreatingSeries((value) => !value)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              </div>
            )}
            {creatingSeries && !collapsed && (
              <form onSubmit={handleCreateSeries} className="flex gap-1 px-3 pb-2">
                <Input
                  value={newSeriesName}
                  onChange={(event) => setNewSeriesName(event.target.value)}
                  placeholder="Series title"
                  aria-label="Series title"
                  autoFocus
                />
                <Button type="submit" size="sm">
                  Add
                </Button>
              </form>
            )}
            {(seriesList ?? []).map((series) => (
              <div key={series.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => handleNavigate({ kind: 'series', id: series.id })}
                  aria-current={
                    selection.kind === 'series' && selection.id === series.id
                      ? 'page'
                      : undefined
                  }
                  aria-label={collapsed ? series.title : undefined}
                  className={cn(
                    navButtonClass(
                      selection.kind === 'series' && selection.id === series.id,
                      collapsed,
                    ),
                    'flex-1',
                  )}
                  {...railTooltipProps(collapsed, series.title)}
                >
                  <Tv className="size-5 shrink-0" aria-hidden />
                  {!collapsed && <span>{series.title}</span>}
                </button>
                {!collapsed && (
                <button
                  type="button"
                  aria-label={`Delete series ${series.title}`}
                  className="px-1 text-muted-foreground hover:text-destructive"
                  onClick={() =>
                    void sidebarRun(async () => {
                      if (
                        !globalThis.confirm(
                          `Delete series "${series.title}"? Episodes stay in your library as standalone items.`,
                        )
                      ) {
                        return;
                      }
                      await deleteSeries(series.id);
                      if (selection.kind === 'series' && selection.id === series.id) {
                        setSelection({ kind: 'all' });
                      }
                    })
                  }
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
                )}
              </div>
            ))}
          </div>
        </nav>

        {!collapsed && sidebarMessage && (
          <p className="mt-3 px-3 text-sm text-destructive" role="alert">
            {sidebarMessage}
          </p>
        )}

        {collapsed ? (
          <button
            type="button"
            onClick={() => setSidebarPreference(false)}
            aria-label="Add by URL"
            className="group relative flex w-full items-center justify-center rounded-md px-2 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...railTooltipProps(true, 'Add by URL')}
          >
            <Link2 className="size-5" aria-hidden />
          </button>
        ) : (
          <form onSubmit={handleManualSave} className="mt-6 space-y-2">
          <h2 className="text-sm font-medium">Add by URL</h2>
          <Input
            value={manualUrl}
            onChange={(event) => setManualUrl(event.target.value)}
            placeholder="https://…"
            aria-label="Video URL"
            inputMode="url"
          />
          <Input
            value={manualTitle}
            onChange={(event) => setManualTitle(event.target.value)}
            placeholder="Title (optional)"
            aria-label="Title (optional)"
          />
          <Button type="submit" className="w-full" disabled={savingManual}>
            {savingManual ? 'Saving…' : 'Save URL'}
          </Button>
          {formMessage?.kind === 'saved' && (
            <p className="text-sm text-success" role="status">
              Saved to your library.
            </p>
          )}
          {formMessage?.kind === 'duplicate' && (
            <p className="text-sm text-warning" role="status">
              Already in your library.
            </p>
          )}
          {formMessage?.kind === 'error' && (
            <p className="text-sm text-destructive" role="alert">
              {formMessage.message}
            </p>
          )}
        </form>
        )}
    </>
  );

  return (
    <div className="flex min-h-screen">
      <aside
        aria-label="Library navigation"
        className={cn(
          'hidden shrink-0 border-r border-border bg-sidebar transition-[width] duration-200 lg:block',
          effectiveCollapsed ? 'w-[4.5rem]' : 'w-64',
        )}
      >
        <div className="sticky top-0 h-screen overflow-y-auto p-3">
          {sidebarContent(effectiveCollapsed, false)}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background px-4 py-3 lg:hidden">
          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className="rounded-md p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <span className="font-semibold">Personal Video Library</span>
        </header>
        <main className="p-4 sm:p-6">
        {taggingItemId && (
          <SaveTaggingBanner
            key={taggingItemId}
            itemId={taggingItemId}
            onClose={() => setTaggingItemId(null)}
          />
        )}
        {saveError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="flex-1">{saveError}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setSaveError(null)}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{heading}</h2>
            {progress && (
              <p className="mt-1 text-sm text-muted-foreground">
                {progress.completed}/{progress.total} completed
                {progress.watching > 0 ? ` · ${progress.watching} watching` : ''}
                {progress.skipped > 0 ? ` · ${progress.skipped} skipped` : ''}
              </p>
            )}
          </div>
          {bulkActive ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setBulkActive(false)}
            >
              Cancel
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isLoading || visibleItems.length === 0}
              onClick={() => setBulkActive(true)}
            >
              Select
            </Button>
          )}
        </div>

        {bulkActive && (
          <div className="mt-3 flex items-center gap-4 rounded-md border border-border p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={allVisibleSelected}
                disabled={visibleIds.length === 0}
                onChange={toggleSelectAll}
                aria-label={allVisibleSelected ? 'Deselect all' : 'Select all'}
              />
              {allVisibleSelected ? 'Deselect all' : 'Select all'}
            </label>
            <span className="text-sm text-muted-foreground" role="status">
              {selectedVisibleIds.length} selected
            </span>
            <span className="flex-1" />
            {selectedVisibleIds.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setConfirmBulkDelete(true)}
              >
                Delete selected
              </Button>
            )}
          </div>
        )}

        {isLoading ? (
          <p className="mt-6 text-sm text-muted-foreground">Loading your library…</p>
        ) : visibleItems.length === 0 ? (
          <div className="mt-10 rounded-lg border border-dashed border-border p-10 text-center">
            <p className="font-medium">Nothing here yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a video page and use the extension popup, the keyboard
              shortcut (Alt+Shift+S), or the right-click menu — or paste a URL
              in the sidebar.
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item) => {
              const itemTags = tagsByItem.get(item.id) ?? [];
              const itemCollections = collectionsByItem.get(item.id) ?? [];
              const itemSeries = item.seriesId
                ? seriesList?.find((series) => series.id === item.seriesId)
                : undefined;
              return (
                <li
                  key={item.id}
                  className={cn(
                    'flex h-full flex-col rounded-lg border border-border bg-card p-3 text-card-foreground',
                    focusedItemId === item.id && 'ring-2 ring-ring',
                    bulkActive &&
                      selectedIdSet.has(item.id) &&
                      'border-primary ring-2 ring-ring',
                  )}
                >
                  <div className="relative aspect-video w-full overflow-hidden rounded-md">
                    <ItemThumbnail item={item} />
                    {bulkActive && (
                      <label className="absolute top-2 left-2 flex cursor-pointer items-center justify-center rounded bg-background/95 p-1.5 shadow">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={selectedIdSet.has(item.id)}
                          onChange={() => toggleItemSelection(item.id)}
                          aria-label={`Select ${item.title}`}
                        />
                        <span className="sr-only">Select {item.title}</span>
                      </label>
                    )}
                  </div>
                  <h3 className="mt-3 line-clamp-2 min-h-10 text-sm font-medium">{item.title}</h3>
                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                    {item.sourceName} · {item.contentType} ·{' '}
                    {new Date(item.createdAt).toLocaleDateString()}
                    {itemSeries
                      ? ` · ${itemSeries.title}${
                          item.seasonNumber !== undefined
                            ? ` S${item.seasonNumber}`
                            : ''
                        }${
                          item.episodeNumber !== undefined
                            ? `E${item.episodeNumber}`
                            : ''
                        }`
                      : ''}
                  </p>
                  {(itemTags.length > 0 || itemCollections.length > 0) && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {itemTags.slice(0, 4).join(' · ')}
                      {itemCollections.length > 0
                        ? `${itemTags.length > 0 ? ' — ' : ''}in ${itemCollections
                            .slice(0, 2)
                            .join(', ')}`
                        : ''}
                    </p>
                  )}
                  {expandedItemId === item.id && (
                    <OrganizePanel key={item.id} item={item} />
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                    {parseHttpUrl(item.originalUrl) && (
                      <Button asChild size="sm" variant="outline">
                        <a href={item.originalUrl} target="_blank" rel="noreferrer">
                          <ExternalLink aria-hidden /> Open
                        </a>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={expandedItemId === item.id ? 'secondary' : 'ghost'}
                      aria-expanded={expandedItemId === item.id}
                      onClick={() =>
                        setExpandedItemId((current) =>
                          current === item.id ? null : item.id,
                        )
                      }
                    >
                      <SlidersHorizontal aria-hidden /> Organize
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDelete(item.id, item.title)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 aria-hidden /> Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        </main>
      </div>

      {effectiveCollapsed && railTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[100] -translate-y-1/2 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background shadow-md"
          style={{ left: railTooltip.left, top: railTooltip.top }}
        >
          {railTooltip.label}
        </div>
      )}

      {drawerVisible && (
        <>
          <div
            data-testid="mobile-nav-overlay"
            aria-hidden
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
            onClick={closeDrawerWithFocus}
          />
          <aside
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="pvl-drawer-enter fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] overflow-y-auto border-r border-border bg-sidebar p-4 shadow-xl lg:hidden"
          >
            {sidebarContent(false, true)}
          </aside>
        </>
      )}

      {confirmBulkDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
            aria-describedby="bulk-delete-desc"
            className="w-full max-w-md rounded-lg bg-background p-5 shadow-lg"
          >
            <h3 id="bulk-delete-title" className="text-base font-semibold">
              Delete {selectedVisibleIds.length} selected{' '}
              {selectedVisibleIds.length === 1 ? 'item' : 'items'}?
            </h3>
            <p id="bulk-delete-desc" className="mt-2 text-sm text-muted-foreground">
              This permanently deletes the selected items and their
              tag/collection links. Collections themselves are not deleted.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                autoFocus
                onClick={() => setConfirmBulkDelete(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void handleConfirmBulkDelete()}
              >
                Delete permanently
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
