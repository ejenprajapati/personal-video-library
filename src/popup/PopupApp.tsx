import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Library,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { useRecentItems } from '../hooks/useItems';
import { useSaveRequest } from '../hooks/useSaveRequest';
import { findByUrl } from '../services/duplicates/find';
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

  const handleSave = useCallback(() => {
    setFoundItemId(null);
    setCheckMessage(null);
    void run((requestId) =>
      chrome.runtime.sendMessage({
        type: 'PVL_SAVE_ACTIVE_TAB',
        requestId,
        source: 'popup',
      }) as Promise<unknown>,
    );
  }, [run]);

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
        <Button className="w-full" disabled={!canSave} onClick={handleSave}>
          {state.phase === 'pending' ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <BookmarkPlus aria-hidden />
          )}
          {state.phase === 'pending' ? 'Saving…' : 'Save to library'}
        </Button>

        {state.phase === 'saved' && (
          <p className="flex items-center gap-2 text-sm text-green-700" role="status">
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
          <p className="flex items-center gap-2 text-sm text-amber-800" role="status">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            Already saved.
            <button
              type="button"
              className="font-medium underline"
              onClick={() => void openDashboard(state.itemId)}
            >
              Open existing item
            </button>
          </p>
        )}
        {state.phase === 'failed' && (
          <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {state.message}
          </p>
        )}
        {state.phase === 'unknown' && (
          <div className="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900" role="alert">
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
                <Button type="button" size="sm" variant="outline" onClick={handleSave}>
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
            {recent.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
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
                    rel="noreferrer"
                    aria-label={`Open ${item.title}`}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
