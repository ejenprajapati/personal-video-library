import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Trash2, X } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAllItems } from '../hooks/useItems';
import { deleteItem, saveManualUrl } from '../db/services/items';
import { parseHttpUrl } from '../utils/url';
import { cn } from '../utils/cn';

type FormMessage =
  | { kind: 'saved' | 'duplicate'; itemId: string }
  | { kind: 'error'; message: string };

function initialParam(name: string): string | null {
  return new URLSearchParams(globalThis.location.search).get(name);
}

export default function DashboardApp() {
  const items = useAllItems();
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [focusedItemId, setFocusedItemId] = useState<string | null>(() =>
    initialParam('itemId'),
  );
  const [saveError, setSaveError] = useState<string | null>(() =>
    initialParam('saveError'),
  );
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [formMessage, setFormMessage] = useState<FormMessage | null>(null);
  const [savingManual, setSavingManual] = useState(false);

  // Focus/error deep links are consumed once, then cleaned from the URL.
  useEffect(() => {
    if (initialParam('itemId') || initialParam('saveError')) {
      const cleaned = new URL(globalThis.location.href);
      cleaned.searchParams.delete('itemId');
      cleaned.searchParams.delete('saveError');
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

  const visibleItems = useMemo(
    () =>
      (items ?? []).filter(
        (item) => selectedSource === 'all' || item.sourceKey === selectedSource,
      ),
    [items, selectedSource],
  );

  const handleManualSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormMessage(null);
    if (!parseHttpUrl(manualUrl)) {
      setFormMessage({
        kind: 'error',
        message: 'Please enter a valid http/https URL.',
      });
      return;
    }
    setSavingManual(true);
    try {
      // Permission-independent by design: no extraction, fetch, or prompt.
      const result = await saveManualUrl({
        url: manualUrl,
        title: manualTitle || undefined,
      });
      setFormMessage({ kind: result.status, itemId: result.itemId });
      setFocusedItemId(result.itemId);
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

  return (
    <div className="flex min-h-screen">
      <aside className="w-64 shrink-0 border-r border-border p-4">
        <h1 className="text-lg font-semibold">Personal Video Library</h1>
        <nav aria-label="Library" className="mt-6 space-y-1">
          <button
            type="button"
            onClick={() => setSelectedSource('all')}
            aria-current={selectedSource === 'all' ? 'page' : undefined}
            className={cn(
              'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-accent',
              selectedSource === 'all' && 'bg-accent font-medium',
            )}
          >
            All Saved
            <span className="text-xs text-muted-foreground">{items?.length ?? 0}</span>
          </button>
          {sources.map((source) => (
            <button
              key={source.key}
              type="button"
              onClick={() => setSelectedSource(source.key)}
              aria-current={selectedSource === source.key ? 'page' : undefined}
              className={cn(
                'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-accent',
                selectedSource === source.key && 'bg-accent font-medium',
              )}
            >
              {source.name}
              <span className="text-xs text-muted-foreground">{source.count}</span>
            </button>
          ))}
        </nav>

        <form onSubmit={handleManualSave} className="mt-8 space-y-2">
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
            <p className="text-sm text-green-700" role="status">Saved to your library.</p>
          )}
          {formMessage?.kind === 'duplicate' && (
            <p className="text-sm text-amber-800" role="status">
              Already in your library.
            </p>
          )}
          {formMessage?.kind === 'error' && (
            <p className="text-sm text-destructive" role="alert">
              {formMessage.message}
            </p>
          )}
        </form>
      </aside>

      <main className="min-w-0 flex-1 p-6">
        {saveError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md bg-red-50 p-3 text-sm text-red-800"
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

        <h2 className="text-xl font-semibold">
          {selectedSource === 'all'
            ? 'All Saved'
            : (sources.find((s) => s.key === selectedSource)?.name ?? 'Saved')}
        </h2>

        {items === undefined ? (
          <p className="mt-6 text-sm text-muted-foreground">Loading your library…</p>
        ) : visibleItems.length === 0 ? (
          <div className="mt-10 rounded-lg border border-dashed border-border p-10 text-center">
            <p className="font-medium">No saved videos yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a video page and use the extension popup, the keyboard
              shortcut (Alt+Shift+S), or the right-click menu — or paste a URL
              in the sidebar.
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item) => (
              <li
                key={item.id}
                className={cn(
                  'rounded-lg border border-border p-3',
                  focusedItemId === item.id && 'ring-2 ring-ring',
                )}
              >
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-video w-full rounded-md object-cover"
                  />
                ) : (
                  <div className="flex aspect-video w-full items-center justify-center rounded-md bg-muted text-lg font-semibold">
                    {item.sourceName.charAt(0)}
                  </div>
                )}
                <h3 className="mt-3 line-clamp-2 text-sm font-medium">{item.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.sourceName} · {item.contentType} ·{' '}
                  {new Date(item.createdAt).toLocaleDateString()}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {parseHttpUrl(item.originalUrl) && (
                    <Button asChild size="sm" variant="outline">
                      <a href={item.originalUrl} target="_blank" rel="noreferrer">
                        <ExternalLink aria-hidden /> Open
                      </a>
                    </Button>
                  )}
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
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
