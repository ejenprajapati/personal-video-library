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
  Bookmark,
  Download,
  ExternalLink,
  Settings2,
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
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useLibrarySearch } from '../hooks/useLibrarySearch';
import type { LibraryFilters, LibrarySort } from '../services/search/types';
import EditSavedItemDialog from './EditSavedItemDialog';
import BackupDialog from './BackupDialog';
import ManageLibrariesDialog from './ManageLibrariesDialog';
import ManageViewsDialog from './ManageViewsDialog';
import SavedItemListView from './SavedItemListView';
import type {
  CardSize,
  MaxColumns,
  SavedItem,
  SavedView,
  SavedViewFilterConfig,
  ThemePreference,
  WatchStatus,
} from '../types/entities';
import SaveTaggingBanner from './SaveTaggingBanner';
import ItemThumbnail from '../components/ItemThumbnail';
import {
  useAllItems,
  useCollectionAssignments,
  useCollectionsWithCounts,
  useLibraries,
  usePreferences,
  useSavedViews,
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
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import {
  builtinLibraryIdForType,
  UNCATEGORIZED_LIBRARY_ID,
} from '../db/defaultLibraries';
import {
  createCollection,
  deleteCollection,
  renameCollection,
} from '../db/services/collections';
import { deleteItem, deleteItems, getItem, saveManualUrl, setWatchStatus } from '../db/services/items';
import { createSeries, deleteSeries } from '../db/services/series';
import { computeSeriesProgress } from '../services/series/progress';
import { parseHttpUrl } from '../utils/url';
import { cn } from '../utils/cn';

type Selection =
  | { kind: 'all' }
  | { kind: 'source'; key: string }
  | { kind: 'collection'; id: string }
  | { kind: 'series'; id: string };

const GRID_COLUMNS_CLASS: Record<MaxColumns, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5',
  6: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6',
};

const CARD_LAYOUT_CLASS: Record<
  CardSize,
  { gap: string; padding: string; title: string }
> = {
  small: { gap: 'gap-3', padding: 'p-2', title: 'text-[13px] leading-snug min-h-9' },
  medium: { gap: 'gap-4', padding: 'p-3', title: 'text-sm min-h-10' },
  large: { gap: 'gap-6', padding: 'p-4', title: 'text-base min-h-12' },
};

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
  const libraries = useLibraries(true);
  const savedViews = useSavedViews(true);
  const librariesById = useMemo(
    () => new Map((libraries ?? []).map((library) => [library.id, library])),
    [libraries],
  );
  const effectiveLibraryId = (item: SavedItem) =>
    item.libraryId ?? builtinLibraryIdForType(item.contentType);
  const libraryNameFor = (item: SavedItem) =>
    librariesById.get(effectiveLibraryId(item))?.name ??
    (item.contentType === 'other' ? 'bookmark' : item.contentType);

  // Seed built-in libraries/views once for fresh installs (worker also
  // ensures onInstalled; idempotent and write-safe outside liveQuery).
  useEffect(() => {
    void ensureDefaultLibrariesAndViews().catch(() => undefined);
  }, []);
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
  const [taggingDuplicate, setTaggingDuplicate] = useState(
    () => initialParam('duplicate') === '1',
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

  // Phase 3: search, filtering, sorting, view preference, edit dialog.
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 180);
  const [filters, setFilters] = useState<LibraryFilters>({});
  const [sort, setSort] = useState<LibrarySort>('recently-added');
  const [viewModeOverride, setViewModeOverride] = useState<'grid' | 'list' | null>(null);
  const viewMode = viewModeOverride ?? preferences?.viewMode ?? 'grid';
  const [editingItem, setEditingItem] = useState<SavedItem | null>(null);
  const [manageLibrariesOpen, setManageLibrariesOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [manageViewsState, setManageViewsState] = useState<{
    open: boolean;
    fromCurrent: boolean;
  }>({ open: false, fromCurrent: false });
  const [activeViewId, setActiveViewId] = useState<string | null>(null);

  const setDashboardViewMode = (next: 'grid' | 'list') => {
    setViewModeOverride(next);
    void updatePreferences({ viewMode: next }).catch(() => undefined);
  };

  // Phase 3.4.2 layout preferences: defaults Medium / 4 columns.
  const [cardSizeOverride, setCardSizeOverride] = useState<CardSize | null>(null);
  const [maxColumnsOverride, setMaxColumnsOverride] = useState<MaxColumns | null>(null);
  const cardSize: CardSize = cardSizeOverride ?? preferences?.cardSize ?? 'medium';
  const maxColumns: MaxColumns = maxColumnsOverride ?? preferences?.maxColumns ?? 4;
  const [layoutSettingsOpen, setLayoutSettingsOpen] = useState(false);

  const setCardLayoutPreference = (patch: { cardSize?: CardSize; maxColumns?: MaxColumns }) => {
    if (patch.cardSize) setCardSizeOverride(patch.cardSize);
    if (patch.maxColumns) setMaxColumnsOverride(patch.maxColumns);
    void updatePreferences(patch).catch(() => undefined);
  };

  // Focus/error deep links are consumed once, then cleaned from the URL.
  useEffect(() => {
    if (initialParam('itemId') || initialParam('saveError') || initialParam('tagging') || initialParam('duplicate')) {
      const cleaned = new URL(globalThis.location.href);
      cleaned.searchParams.delete('itemId');
      cleaned.searchParams.delete('saveError');
      cleaned.searchParams.delete('tagging');
      cleaned.searchParams.delete('duplicate');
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

  const availableTags = useMemo(
    () =>
      [
        ...new Map(
          (tagAssignments ?? []).map((assignment) => [assignment.tag.id, assignment.tag]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [tagAssignments],
  );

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

  const visibleItemsBeforeSearch = useMemo(() => {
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

  // Phase 3: search and filters compose inside the current section scope.
  const sectionFilters = useMemo<LibraryFilters>(() => {
    const base: LibraryFilters = { ...filters };
    if (selection.kind === 'source') {
      base.sourceKey = selection.key;
    }
    if (selection.kind === 'collection') {
      base.collectionId = selection.id;
    }
    if (selection.kind === 'series') {
      // The snapshot already scopes series view in visibleItems; retain
      // series episodes by filtering with an impossible/known source below.
    }
    return base;
  }, [filters, selection]);

  const searchRefreshKey = useMemo(() => {
    const itemKey = (items ?? []).reduce(
      (key, item) => key + item.updatedAt + item.createdAt,
      0,
    );
    const libraryKey = (libraries ?? []).reduce(
      (key, library) => key + library.updatedAt + library.name.length,
      0,
    );
    return itemKey + libraryKey;
  }, [items, libraries]);
  const librarySearch = useLibrarySearch(debouncedSearch, sectionFilters, sort, searchRefreshKey);
  const visibleItems = useMemo(() => {
    const hasSearchOrFilter =
      Boolean(debouncedSearch.trim()) ||
      Object.values(sectionFilters).some((value) => value !== undefined);

    let scoped = visibleItemsBeforeSearch;
    if (selection.kind === 'series') {
      scoped = visibleItemsBeforeSearch.filter((item) => item.seriesId === selection.id);
    }

    if (!hasSearchOrFilter) {
      // Snapshot-loading is not a prerequisite for browsing/empty states.
      return [...scoped].sort((a, b) => {
        if (sort === 'oldest-added') return a.createdAt - b.createdAt;
        if (sort === 'alphabetical') return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
        if (sort === 'recently-updated') return b.updatedAt - a.updatedAt;
        return b.createdAt - a.createdAt;
      });
    }

    const resultIds = new Set(librarySearch.items.map((item) => item.id));
    return scoped.filter((item) => resultIds.has(item.id));
  }, [debouncedSearch, sectionFilters, selection, visibleItemsBeforeSearch, librarySearch.items, sort]);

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

  const resolvedActiveViewId =
    activeViewId && savedViews?.some((view) => view.id === activeViewId && view.visible)
      ? activeViewId
      : null;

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
    if (resolvedActiveViewId) {
      return (
        savedViews?.find((view) => view.id === resolvedActiveViewId)?.name ??
        'All Saved'
      );
    }
    if (filters.libraryId) {
      return (
        librariesById.get(filters.libraryId)?.name ??
        'All Saved'
      );
    }
    return 'All Saved';
  }, [
    selection,
    sources,
    collections,
    selectedSeries,
    resolvedActiveViewId,
    savedViews,
    filters.libraryId,
    librariesById,
  ]);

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
      // Save-time tagging only for genuinely new items. Duplicates keep the
      // focused card + "Already in your library" message and never trigger
      // the new-save tag-suggestion flow.
      if (result.status === 'saved') {
        setExpandedItemId(result.itemId);
        const saved = await getItem(result.itemId);
        if (saved?.classificationConfidence === 'low') {
          setTaggingDuplicate(false);
          setTaggingItemId(result.itemId);
        }
      }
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
  const handleNavigate = (
    next: Selection,
    options?: { preserveFilters?: boolean },
  ) => {
    if (!options?.preserveFilters) {
      setFilters({});
      setSearchText('');
      setActiveViewId(null);
    }
    setSelection(next);
    setDrawerOpen(false);
  };
  const normaliseViewSort = (sortValue: SavedViewFilterConfig['sort']): LibrarySort => {
    switch (sortValue) {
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
  };
  const applySavedView = (view: SavedView) => {
    setFilters({
      libraryId: view.filters.libraryId,
      sourceKey: view.filters.sourceKey,
      contentType: view.filters.contentType,
      collectionId: view.filters.collectionId,
      tagId: view.filters.tagId,
      watchStatus: view.filters.watchStatus,
      archived: view.filters.archived,
      dateFrom: view.filters.dateFrom,
      dateTo: view.filters.dateTo,
    });
    setSearchText(view.filters.query ?? '');
    if (view.filters.sort) {
      setSort(normaliseViewSort(view.filters.sort));
    }
    setActiveViewId(view.id);
    handleNavigate({ kind: 'all' }, { preserveFilters: true });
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
              aria-current={
                selection.kind === 'all' && !resolvedActiveViewId && !filters.libraryId
                  ? 'page'
                  : undefined
              }
              aria-label={collapsed ? 'All Saved' : undefined}
              className={navButtonClass(
                selection.kind === 'all' && !resolvedActiveViewId && !filters.libraryId,
                collapsed,
              )}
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
              <div className="flex items-center justify-between px-3 pb-1">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Library
                </h2>
                <button
                  type="button"
                  aria-label="Manage libraries"
                  title="Manage libraries"
                  onClick={() => setManageLibrariesOpen(true)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Settings2 className="size-4" aria-hidden />
                </button>
              </div>
            )}
            {(libraries ?? [])
              .filter((library) => library.visible && library.id !== UNCATEGORIZED_LIBRARY_ID)
              .map((library) => {
                const Icon =
                  library.builtinType === 'tv-series' || library.builtinType === 'anime'
                    ? Tv
                    : library.builtinType === 'movie' || library.builtinType === 'bookmark'
                      ? Folder
                      : LayoutGrid;
                const count = (items ?? []).filter(
                  (item) => effectiveLibraryId(item) === library.id,
                ).length;
                return (
                  <button
                    key={library.id}
                    type="button"
                    aria-label={collapsed ? library.name : undefined}
                    onClick={() => {
                      setActiveViewId(null);
                      setSearchText('');
                      setFilters({ libraryId: library.id });
                      handleNavigate({ kind: 'all' }, { preserveFilters: true });
                    }}
                    className={navButtonClass(
                      selection.kind === 'all' &&
                        !resolvedActiveViewId &&
                        filters.libraryId === library.id,
                      collapsed,
                    )}
                    {...railTooltipProps(collapsed, library.name)}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden />
                    {!collapsed && (
                      <>
                        <span className="truncate">{library.name}</span>
                        <span className="text-xs text-muted-foreground">{count}</span>
                      </>
                    )}
                  </button>
                );
              })}
          </div>

          <div>
            {!collapsed && (
              <div className="flex items-center justify-between px-3 pb-1">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Library views
                </h2>
                <button
                  type="button"
                  aria-label="Manage views"
                  title="Manage views"
                  onClick={() => setManageViewsState({ open: true, fromCurrent: false })}
                  className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Settings2 className="size-4" aria-hidden />
                </button>
              </div>
            )}
            {(savedViews ?? [])
              .filter((view) => view.visible)
              .map((view) => {
                const Icon =
                  view.builtinKey === 'want-to-watch'
                    ? SlidersHorizontal
                    : view.builtinKey === 'watching'
                      ? Tv
                      : view.builtinKey === 'archived'
                        ? Folder
                        : view.kind === 'custom'
                          ? Bookmark
                          : LayoutGrid;
                return (
                  <button
                    key={view.id}
                    type="button"
                    aria-label={collapsed ? view.name : undefined}
                    onClick={() => applySavedView(view)}
                    className={navButtonClass(resolvedActiveViewId === view.id, collapsed)}
                    {...railTooltipProps(collapsed, view.name)}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden />
                    {!collapsed && <span className="truncate">{view.name}</span>}
                  </button>
                );
              })}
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
                      className="rounded px-1 text-destructive-muted-fg hover:bg-destructive-muted-bg hover:text-destructive-muted-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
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
                  className="rounded px-1 text-destructive-muted-fg hover:bg-destructive-muted-bg hover:text-destructive-muted-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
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
          <div className="mt-2 space-y-1">
            <button
              type="button"
              onClick={() => setSidebarPreference(false)}
              aria-label="Add by URL"
              className="group relative flex w-full items-center justify-center rounded-md px-2 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...railTooltipProps(true, 'Add by URL')}
            >
              <Link2 className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              aria-label="Backup & Restore"
              className="group relative flex w-full items-center justify-center rounded-md px-2 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...railTooltipProps(true, 'Backup & Restore')}
            >
              <Download className="size-5" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
          <form onSubmit={handleManualSave} className="space-y-2">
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
        <div className="border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-start gap-2"
            onClick={() => {
              setBackupOpen(true);
              setDrawerOpen(false);
            }}
          >
            <Download className="size-4" aria-hidden />
            Backup &amp; Restore
          </Button>
        </div>
        </div>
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
            duplicate={taggingDuplicate}
            onClose={() => {
              setTaggingItemId(null);
              setTaggingDuplicate(false);
            }}
          />
        )}
        {saveError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md bg-destructive-muted-bg p-3 text-sm text-destructive-muted-fg"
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

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label className="relative min-w-52 flex-1 sm:max-w-md">
            <span className="sr-only">Search library</span>
            <Input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search title, tags, source, collection, series…"
              aria-label="Search library"
              className="pr-3"
            />
          </label>
          <select
            aria-label="Filter library"
            value={filters.libraryId ?? ''}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                libraryId: event.target.value || undefined,
                contentType: undefined,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All libraries</option>
            {(libraries ?? [])
              .filter(
                (library) =>
                  library.id !== UNCATEGORIZED_LIBRARY_ID ||
                  filters.libraryId === UNCATEGORIZED_LIBRARY_ID,
              )
              .map((library) => (
                <option key={library.id} value={library.id}>
                  {library.name}
                </option>
              ))}
          </select>
          <select
            aria-label="Filter source"
            value={filters.sourceKey ?? ''}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                sourceKey: event.target.value || undefined,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All sources</option>
            {sources.map((source) => (
              <option key={source.key} value={source.key}>{source.name}</option>
            ))}
          </select>
          <select
            aria-label="Filter collection"
            value={filters.collectionId ?? ''}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                collectionId: event.target.value || undefined,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All collections</option>
            {(collections ?? []).map((collection) => (
              <option key={collection.id} value={collection.id}>{collection.name}</option>
            ))}
          </select>
          <select
            aria-label="Filter watch status"
            value={filters.watchStatus ?? ''}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                watchStatus: event.target.value || undefined,
                archived: event.target.value ? undefined : current.archived,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All statuses</option>
            {['want-to-watch', 'watching', 'completed', 'skipped'].map((value) => (
              <option key={value} value={value}>{value.replaceAll('-', ' ')}</option>
            ))}
          </select>
          <select
            aria-label="Filter tag"
            value={filters.tagId ?? ''}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                tagId: event.target.value || undefined,
              }))
            }
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">All tags</option>
            {[...(new Map((tagAssignments ?? []).map((assignment) => [assignment.tag.id, assignment.tag])).values())]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((tag) => (
                <option key={tag.id} value={tag.id}>{tag.name}</option>
              ))}
          </select>
          <select
            aria-label="Sort saved items"
            value={sort}
            onChange={(event) => setSort(event.target.value as LibrarySort)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="recently-added">Recently added</option>
            <option value="oldest-added">Oldest added</option>
            <option value="alphabetical">Alphabetical</option>
            <option value="recently-updated">Recently updated</option>
          </select>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>From</span>
              <Input
                aria-label="Saved date from"
                type="date"
                className="h-9 w-36"
                value={filters.dateFrom ? new Date(filters.dateFrom).toISOString().slice(0, 10) : ''}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    dateFrom: event.target.value
                      ? new Date(`${event.target.value}T00:00:00`).getTime()
                      : undefined,
                  }))
                }
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>To</span>
              <Input
                aria-label="Saved date to"
                type="date"
                className="h-9 w-36"
                value={filters.dateTo ? new Date(filters.dateTo).toISOString().slice(0, 10) : ''}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    dateTo: event.target.value
                      ? new Date(`${event.target.value}T23:59:59.999`).getTime()
                      : undefined,
                  }))
                }
              />
            </label>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Save view"
              className="h-9 px-3"
              onClick={() => setManageViewsState({ open: true, fromCurrent: true })}
            >
              Save view
            </Button>
            <Button
              type="button"
              size="icon"
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setDashboardViewMode('grid')}
            >
              <LayoutGrid className="size-4" aria-hidden />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setDashboardViewMode('list')}
            >
              <Menu className="size-4" aria-hidden />
            </Button>
            <div className="relative">
              <Button
                type="button"
                size="icon"
                variant={layoutSettingsOpen ? 'secondary' : 'ghost'}
                aria-label="Layout settings"
                aria-expanded={layoutSettingsOpen}
                aria-controls="layout-settings-panel"
                onClick={() => setLayoutSettingsOpen((current) => !current)}
              >
                <Settings2 className="size-4" aria-hidden />
              </Button>
              {layoutSettingsOpen && (
                <>
                  <div
                    aria-hidden
                    className="fixed inset-0 z-30"
                    onClick={() => setLayoutSettingsOpen(false)}
                  />
                  <div
                    id="layout-settings-panel"
                    role="dialog"
                    aria-label="Layout settings"
                    className="absolute top-full right-0 z-40 mt-2 w-64 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-lg"
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setLayoutSettingsOpen(false);
                    }}
                  >
                    <div className="space-y-3">
                      <div>
                        <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                          Card size
                        </p>
                        <div className="flex gap-1" role="group" aria-label="Card size">
                          {(['small', 'medium', 'large'] as CardSize[]).map((size) => (
                            <Button
                              key={size}
                              type="button"
                              size="sm"
                              variant={cardSize === size ? 'secondary' : 'ghost'}
                              aria-pressed={cardSize === size}
                              onClick={() => setCardLayoutPreference({ cardSize: size })}
                              className="flex-1 capitalize"
                            >
                              {size}
                            </Button>
                          ))}
                        </div>
                      </div>
                      <label className="block text-xs font-medium text-muted-foreground">
                        Maximum cards per row
                        <select
                          aria-label="Maximum cards per row"
                          value={maxColumns}
                          onChange={(event) =>
                            setCardLayoutPreference({
                              maxColumns: Number(event.target.value) as MaxColumns,
                            })
                          }
                          className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                        >
                          {[2, 3, 4, 5, 6].map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {librarySearch.loading && isLoading && (
          <p className="mt-2 text-xs text-muted-foreground">Loading library…</p>
        )}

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
                variant="mutedDestructive"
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
        ) : viewMode === 'list' ? (
          <SavedItemListView
            items={visibleItems}
            tagNamesByItem={tagsByItem}
            collectionNamesByItem={collectionsByItem}
            libraryNameByItem={new Map(
              visibleItems.map((item) => [item.id, libraryNameFor(item)]),
            )}
            onOpen={(item) => {
              if (parseHttpUrl(item.originalUrl)) {
                window.open(item.originalUrl, '_blank', 'noopener,noreferrer');
              }
            }}
            onEdit={(item) => setEditingItem(item)}
            onDelete={(item) => void handleDelete(item.id, item.title)}
          />
        ) : (
          <ul className={cn('mt-6 grid auto-rows-fr', GRID_COLUMNS_CLASS[maxColumns], CARD_LAYOUT_CLASS[cardSize].gap)}>
            {visibleItems.map((item) => {
              const itemTags = tagsByItem.get(item.id) ?? [];
              const itemCollections = collectionsByItem.get(item.id) ?? [];
              const itemSeries = item.seriesId
                ? seriesList?.find((series) => series.id === item.seriesId)
                : undefined;
              return (
                <li
                  key={item.id}
                  data-item-id={item.id}
                  className={cn(
                    '@container flex h-full flex-col rounded-lg border border-border bg-card text-card-foreground',
                    CARD_LAYOUT_CLASS[cardSize].padding,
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
                  <h3 className={cn('mt-3 line-clamp-2 font-medium', CARD_LAYOUT_CLASS[cardSize].title)}>{item.title}</h3>
                  <label className="mt-2 flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Watch status</span>
                    <select
                      aria-label={`Watch status for ${item.title}`}
                      value={item.watchStatus}
                      onChange={(event) =>
                        void setWatchStatus(item.id, event.target.value as WatchStatus).catch(() => undefined)
                      }
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {['want-to-watch', 'watching', 'completed', 'skipped'].map((status) => (
                        <option key={status} value={status}>{status.replaceAll('-', ' ')}</option>
                      ))}
                    </select>
                  </label>
                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                    {item.sourceName} · {libraryNameFor(item)} ·{' '}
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

                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
                      {parseHttpUrl(item.originalUrl) && (
                        <Button asChild size="sm" variant="outline" className="shrink-0 px-2">
                          <a
                            href={item.originalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open"
                          >
                            <ExternalLink aria-hidden />{' '}
                            <span className="pvl-action-label">Open</span>
                          </a>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={expandedItemId === item.id ? 'secondary' : 'ghost'}
                        className="shrink-0 px-2"
                        aria-label="Organize"
                        aria-expanded={expandedItemId === item.id}
                        onClick={() =>
                          setExpandedItemId((current) =>
                            current === item.id ? null : item.id,
                          )
                        }
                      >
                        <SlidersHorizontal aria-hidden />{' '}
                        <span className="pvl-action-label">Organize</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 px-2"
                        aria-label="Edit"
                        onClick={() => setEditingItem(item)}
                      >
                        <Pencil aria-hidden /> <span className="pvl-action-label">Edit</span>
                      </Button>
                    </div>
                    <Button
                      size="icon"
                      variant="mutedDestructive"
                      className="h-8 w-8 shrink-0 px-0"
                      title="Delete"
                      onClick={() => void handleDelete(item.id, item.title)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        </main>
        {expandedItemId && (() => {
          const organizeItem =
            (items ?? []).find((item) => item.id === expandedItemId) ??
            visibleItems.find((item) => item.id === expandedItemId);
          return organizeItem ? (
            <OrganizePanel
              key={organizeItem.id}
              item={organizeItem}
              open={true}
              onClose={() => setExpandedItemId(null)}
            />
          ) : null;
        })()}
        {editingItem && (
          <EditSavedItemDialog
            key={editingItem.id}
            item={editingItem}
            libraries={libraries ?? []}
            open={Boolean(editingItem)}
            onClose={() => setEditingItem(null)}
          />
        )}
        <ManageLibrariesDialog
          open={manageLibrariesOpen}
          onClose={() => setManageLibrariesOpen(false)}
        />
        <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
        {manageViewsState.open && (
          <ManageViewsDialog
            key={manageViewsState.fromCurrent ? 'from-current' : 'manage'}
            open={manageViewsState.open}
            onClose={() => setManageViewsState({ open: false, fromCurrent: false })}
            libraries={libraries ?? []}
            sources={sources}
            collections={collections ?? []}
            tags={availableTags}
            currentFilters={filters}
            currentQuery={searchText}
            currentSort={sort}
            initialFromCurrent={manageViewsState.fromCurrent}
            onViewDeleted={(deletedId) => {
              if (activeViewId === deletedId) setActiveViewId(null);
            }}
          />
        )}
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
                variant="mutedDestructive"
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
