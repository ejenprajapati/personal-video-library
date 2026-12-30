import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Library,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import TagEditor, { type PendingManualTag } from '../components/TagEditor';
import { useItem, useLibraries, usePreferences, useRecentItems } from '../hooks/useItems';
import { useApplyTheme } from '../hooks/useTheme';
import { useSaveRequest } from '../hooks/useSaveRequest';
import { tagsForItem, assignTagByName } from '../db/services/tags';
import { assignItemToLibrary } from '../db/services/items';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import { builtinLibraryIdForType } from '../db/defaultLibraries';
import { findByUrl } from '../services/duplicates/find';
import { suggestTags } from '../services/tags/suggestTags';
import { youtubeThumbnailUrl } from '../services/metadata/providers/youtube';
import { normaliseNameKey } from '../utils/text';
import { parseHttpUrl } from '../utils/url';

interface CurrentTab {
  title: string;
  url: string;
}

function dashboardUrl(itemId?: string): string {
  const base = chrome.runtime.getURL('src/dashboard/index.html');
  return itemId ? `${base}?itemId=${encodeURIComponent(itemId)}` : base;
}

async function openDashboard(itemId?: string): Promise<void> {
  await chrome.tabs.create({ url: dashboardUrl(itemId) });
}

export default function PopupApp() {
  const [currentTab, setCurrentTab] = useState<CurrentTab | null>(null);
  const [tabLoaded, setTabLoaded] = useState(false);
  const [foundItemId, setFoundItemId] = useState<string | null>(null);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);
  const { state, run } = useSaveRequest();
  const recent = useRecentItems(5);
  const preferences = usePreferences();
  const libraries = useLibraries(true);
  useApplyTheme();

  useEffect(() => {
    void ensureDefaultLibrariesAndViews().catch(() => undefined);
  }, []);
  // Save-time tagging state (Phase 2.1), all scoped by itemId so a stale
  // selection/applied/skipped state can never leak into the next save.
  // Selection keys null means "all current suggestions selected" (default).
  const [tagSelectionState, setTagSelectionState] = useState<{
    itemId: string | null;
    keys: string[] | null;
  }>({ itemId: null, keys: null });
  const [skippedItemId, setSkippedItemId] = useState<string | null>(null);
  const [appliedState, setAppliedState] = useState<{
    itemId: string | null;
    names: string[];
  }>({ itemId: null, names: [] });
  const [applyingItemId, setApplyingItemId] = useState<string | null>(null);
  const [manualTags, setManualTags] = useState<PendingManualTag[]>([]);
  const [libraryChoice, setLibraryChoice] = useState<string | null>(null);
  const [libraryMovedMessage, setLibraryMovedMessage] = useState<{
    itemId: string | null;
    text: string;
  }>({ itemId: null, text: '' });
  const [classificationApplied, setClassificationApplied] = useState(false);
  const [applyErrorState, setApplyErrorState] = useState<{
    itemId: string | null;
    message: string;
  }>({ itemId: null, message: '' });

  const savedItemId =
    state.phase === 'saved' || state.phase === 'duplicate' ? state.itemId : null;
  const savedItem = useItem(savedItemId);
  const assignedTags = useLiveQuery(
    async () => (savedItemId ? tagsForItem(savedItemId) : undefined),
    [savedItemId],
  );

  const suggestions = useMemo(() => {
    if (!savedItem || !assignedTags || preferences?.smartTagsEnabled === false || state.phase !== 'saved') {
      return [];
    }
    return suggestTags({
      title: savedItem.title,
      description: savedItem.description,
      creator: savedItem.creator,
      sourceName: savedItem.sourceName,
      contentType: savedItem.contentType,
      existingTagNames: assignedTags.map((tag) => tag.name),
    });
  }, [savedItem, assignedTags, preferences, state.phase]);

  const selectedKeys = useMemo(() => {
    if (tagSelectionState.itemId === savedItemId && tagSelectionState.keys) {
      return tagSelectionState.keys;
    }
    return suggestions.map((tag) => normaliseNameKey(tag));
  }, [tagSelectionState, savedItemId, suggestions]);

  const isSkippedForItem = savedItemId !== null && skippedItemId === savedItemId;
  const appliedNames =
    savedItemId !== null && appliedState.itemId === savedItemId
      ? appliedState.names
      : null;
  const applyError =
    savedItemId !== null && applyErrorState.itemId === savedItemId
      ? applyErrorState.message
      : null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (!cancelled && tab) {
          setCurrentTab({ title: tab.title ?? '', url: tab.url ?? '' });
        }
      } catch {
        // Tab info unavailable: the save attempt will surface an error.
      } finally {
        if (!cancelled) setTabLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const parsedUrl = currentTab ? parseHttpUrl(currentTab.url) : null;
  const canSave = parsedUrl !== null && state.phase !== 'pending';

  const handleSave = useCallback(
    (refresh = false) => {
      setFoundItemId(null);
      setCheckMessage(null);
      setManualTags([]);
      setLibraryChoice(null);
      setLibraryMovedMessage({ itemId: null, text: '' });
      setClassificationApplied(false);
      void run((requestId) =>
        chrome.runtime.sendMessage({
          type: 'PVL_SAVE_ACTIVE_TAB',
          requestId,
          source: 'popup',
          refresh,
        }) as Promise<unknown>,
      );
    },
    [run],
  );

  const handleToggleSuggestion = (tag: string) => {
    const key = normaliseNameKey(tag);
    const nextKeys = selectedKeys.includes(key)
      ? selectedKeys.filter((existing) => existing !== key)
      : [...selectedKeys, key];
    setTagSelectionState({ itemId: savedItemId, keys: nextKeys });
  };

  const handleAddSelectedTags = async () => {
    if (!savedItem || !savedItemId) return;
    const selectedDisplays = suggestions.filter((tag) =>
      selectedKeys.includes(normaliseNameKey(tag)),
    );
    if (selectedDisplays.length === 0 && manualTags.length === 0) return;
    setApplyingItemId(savedItemId);
    setApplyErrorState({ itemId: savedItemId, message: '' });
    try {
      // The item is already persisted; a tagging failure here can never
      // lose the save — it only leaves tags unapplied (retryable).
      await Promise.all([
        ...selectedDisplays.map((tag) => assignTagByName(savedItem.id, tag, 'suggested')),
        ...manualTags.map((tag) => assignTagByName(savedItem.id, tag.name, 'manual')),
      ]);
      setAppliedState({
        itemId: savedItemId,
        names: [...selectedDisplays, ...manualTags.map((tag) => tag.name)],
      });
      setManualTags([]);
    } catch {
      setApplyErrorState({
        itemId: savedItemId,
        message: 'Tags could not be added — the video is still saved. Try again or use Organize in the library.',
      });
    } finally {
      setApplyingItemId(null);
    }
  };

  const handleCheckLibrary = useCallback(async () => {
    if (!currentTab) return;
    const existing = await findByUrl(currentTab.url).catch(() => undefined);
    if (existing) {
      setFoundItemId(existing.id);
      setCheckMessage(null);
    } else {
      setFoundItemId(null);
      setCheckMessage('Not in your library yet — retrying the save is safe.');
    }
  }, [currentTab]);

  return (
    <div className="w-[340px] space-y-4 p-4">
      <header className="flex items-center gap-2">
        <Library className="size-5" aria-hidden />
        <h1 className="text-base font-semibold">Video Library</h1>
      </header>

      <section aria-label="Current page" className="space-y-1">
        {tabLoaded && parsedUrl ? (
          <>
            <p className="line-clamp-2 text-sm font-medium">
              {currentTab?.title || parsedUrl.hostname}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {parsedUrl.hostname}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tabLoaded
              ? 'This page cannot be saved (browser/internal pages are not supported).'
              : 'Reading current tab…'}
          </p>
        )}
      </section>

      <div className="space-y-2">
        <Button className="w-full" disabled={!canSave} onClick={() => handleSave()}>
          {state.phase === 'pending' ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <BookmarkPlus aria-hidden />
          )}
          {state.phase === 'pending' ? 'Saving…' : 'Save to library'}
        </Button>

        {state.phase === 'saved' && (
          <p className="flex items-center gap-2 text-sm text-success" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            Saved.
            <button
              type="button"
              className="font-medium underline"
              onClick={() => void openDashboard(state.itemId)}
            >
              Open in library
            </button>
          </p>
        )}
        {state.phase === 'duplicate' && (
          <p className="flex items-center gap-2 text-sm text-warning" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            Already in your library.
            <button
              type="button"
              className="font-medium underline"
              onClick={() => void openDashboard(state.itemId)}
            >
              Open existing item
            </button>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => handleSave(true)}
            >
              <RefreshCw className="mr-1 inline size-3.5" aria-hidden />
              Refresh info
            </button>
          </p>
        )}
        {savedItemId && state.phase === 'saved' && savedItem?.classificationConfidence === 'low' && !classificationApplied && (
          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm font-medium">Choose a library for this item</p>
            <p className="text-xs text-muted-foreground">
              {savedItem.title} · {savedItem.sourceName}
            </p>
            {(() => {
              const currentLibraryId =
                savedItem.libraryId ?? builtinLibraryIdForType(savedItem.contentType);
              const options =
                libraries && libraries.length > 0
                  ? libraries
                  : (['video', 'movie', 'tv-series', 'anime', 'playlist', 'bookmark'] as const).map(
                      (builtinType) => ({
                        id: builtinLibraryIdForType(builtinType),
                        name: builtinType.replaceAll('-', ' '),
                        builtinType,
                      }),
                    );
              const effectiveLibraryId = libraryChoice ?? currentLibraryId;
              return (
                <>
                  <select
                    aria-label="Primary library"
                    value={effectiveLibraryId}
                    onChange={(event) => setLibraryChoice(event.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  >
                    {options.map((library) => (
                      <option key={library.id} value={library.id}>
                        {library.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const target = options.find((option) => option.id === effectiveLibraryId);
                        const incompatible = Boolean(
                          savedItem.seriesId &&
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
                          setApplyErrorState({
                            itemId: savedItemId,
                            message:
                              'Library not changed. The item and its series relationship were preserved.',
                          });
                          return;
                        }
                        void ensureDefaultLibrariesAndViews()
                          .then(() =>
                            assignItemToLibrary(
                              savedItem.id,
                              effectiveLibraryId,
                              incompatible,
                            ),
                          )
                          .then(() => {
                            setClassificationApplied(true);
                            setLibraryMovedMessage({
                              itemId: savedItemId,
                              text: `Saved to ${target?.name ?? 'selected library'}.`,
                            });
                          })
                          .catch(() =>
                            setApplyErrorState({
                              itemId: savedItemId,
                              message:
                                'Library could not be changed. The saved item remains in your library.',
                            }),
                          );
                      }}
                    >
                      Confirm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setClassificationApplied(true)}
                    >
                      Cancel
                    </Button>
                  </div>
                  {applyError && (
                    <p className="text-sm text-destructive" role="alert">
                      {applyError}
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        )}
        {savedItemId &&
          state.phase === 'saved' &&
          savedItem &&
          savedItem.classificationConfidence !== 'low' &&
          libraries &&
          libraries.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Primary library"
                value={
                  libraryChoice ??
                  savedItem.libraryId ??
                  builtinLibraryIdForType(savedItem.contentType)
                }
                onChange={(event) => setLibraryChoice(event.target.value)}
                className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs"
              >
                {libraries.map((library) => (
                  <option key={library.id} value={library.id}>
                    {library.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  !libraryChoice ||
                  libraryChoice ===
                    (savedItem.libraryId ?? builtinLibraryIdForType(savedItem.contentType))
                }
                onClick={() => {
                  if (!libraryChoice) return;
                  const target = libraries.find((library) => library.id === libraryChoice);
                  const incompatible = Boolean(
                    savedItem.seriesId &&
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
                    setApplyErrorState({
                      itemId: savedItemId,
                      message:
                        'Library not changed. The item and its series relationship were preserved.',
                    });
                    return;
                  }
                  void assignItemToLibrary(savedItem.id, libraryChoice, incompatible)
                    .then(() => {
                      setLibraryMovedMessage({
                        itemId: savedItemId,
                        text: `Moved to ${target?.name ?? 'selected library'}.`,
                      });
                    })
                    .catch(() =>
                      setApplyErrorState({
                        itemId: savedItemId,
                        message:
                          'Library could not be changed. The saved item remains in your library.',
                      }),
                    );
                }}
              >
                Move
              </Button>
            </div>
          )}
        {savedItemId &&
          libraryMovedMessage.itemId === savedItemId &&
          libraryMovedMessage.text && (
            <p className="flex items-center gap-2 text-xs text-success" role="status">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              {libraryMovedMessage.text}
            </p>
          )}
        {savedItemId && appliedNames && (
          <p className="flex items-center gap-2 text-sm text-success" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            Added tags: {appliedNames.join(', ')}
          </p>
        )}
        {savedItemId && state.phase === 'saved' && !appliedNames && !isSkippedForItem && suggestions.length > 0 && (
          <div className="space-y-2" aria-label="Suggested tags">
            <TagEditor
              assignedTags={assignedTags ?? []}
              suggestions={suggestions}
              suggestedKeys={selectedKeys}
              onSuggestedToggle={handleToggleSuggestion}
              manualTags={manualTags}
              onManualTagsChange={setManualTags}
              compactSaveMode
            />
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  (selectedKeys.length === 0 && manualTags.length === 0) || applyingItemId === savedItemId
                }
                onClick={() => void handleAddSelectedTags()}
              >
                {applyingItemId === savedItemId ? 'Adding…' : 'Add selected tags'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSkippedItemId(savedItemId)}
              >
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
        {state.phase === 'failed' && (
          <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {state.message}
          </p>
        )}
        {state.phase === 'unknown' && (
          <div className="space-y-2 rounded-md bg-warning/10 p-3 text-sm text-warning" role="alert">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {state.message}
            </p>
            {foundItemId ? (
              <button
                type="button"
                className="font-medium underline"
                onClick={() => void openDashboard(foundItemId)}
              >
                Found it — open the saved item
              </button>
            ) : (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCheckLibrary()}>
                  <Search aria-hidden /> Check library
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => handleSave()}>
                  <RotateCcw aria-hidden /> Retry save
                </Button>
              </div>
            )}
            {checkMessage && <p>{checkMessage}</p>}
          </div>
        )}
      </div>

      <section aria-label="Recently saved" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Recently saved</h2>
          <button
            type="button"
            className="text-xs font-medium text-muted-foreground underline"
            onClick={() => void openDashboard()}
          >
            Open library
          </button>
        </div>
        {recent === undefined ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing saved yet.</p>
        ) : (
          <ul className="space-y-2">
            {recent.map((item) => {
              const thumb =
                (item.thumbnailUrl && parseHttpUrl(item.thumbnailUrl)
                  ? item.thumbnailUrl
                  : undefined) ?? youtubeThumbnailUrl(item.originalUrl);
              return (
              <li key={item.id} className="flex items-center gap-2">
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-9 w-14 shrink-0 rounded object-cover"
                  />
                ) : (
                  <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded bg-muted text-xs font-semibold">
                    {item.sourceName.charAt(0)}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{item.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {item.sourceName}
                  </span>
                </span>
                {parseHttpUrl(item.originalUrl) && (
                  <a
                    href={item.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.title}`}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                )}
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
