import { useState } from 'react';
import type { Library, SavedItem, WatchStatus } from '../types/entities';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { assignItemToLibrary, updateItem } from '../db/services/items';
import { builtinLibraryIdForType } from '../db/defaultLibraries';

interface EditSavedItemDialogProps {
  item: SavedItem;
  libraries?: Library[];
  open: boolean;
  onClose: () => void;
}

type LibraryOption = Pick<Library, 'id' | 'name' | 'builtinType'>;

const FALLBACK_LIBRARY_OPTIONS: LibraryOption[] = [
  'video',
  'movie',
  'tv-series',
  'anime',
  'playlist',
  'bookmark',
].map((builtinType) => ({
  id: builtinLibraryIdForType(builtinType),
  name: builtinType,
  builtinType: builtinType as LibraryOption['builtinType'],
}));
const WATCH_STATUSES: WatchStatus[] = ['want-to-watch', 'watching', 'completed', 'skipped'];

export default function EditSavedItemDialog({
  item,
  libraries = [],
  open,
  onClose,
}: EditSavedItemDialogProps) {
  const libraryOptions: LibraryOption[] =
    libraries.length > 0 ? libraries : FALLBACK_LIBRARY_OPTIONS;
  const currentLibraryId =
    item.libraryId ?? builtinLibraryIdForType(item.contentType);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? '');
  const [thumbnailUrl, setThumbnailUrl] = useState(item.thumbnailUrl ?? '');
  const [creator, setCreator] = useState(item.creator ?? '');
  const [durationSeconds, setDurationSeconds] = useState(
    item.durationSeconds !== undefined ? String(item.durationSeconds) : '',
  );
  const [libraryId, setLibraryId] = useState(currentLibraryId);
  const [watchStatus, setWatchStatus] = useState<WatchStatus>(item.watchStatus);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const parsedDuration = durationSeconds.trim() === ''
      ? undefined
      : Number(durationSeconds);
    if (parsedDuration !== undefined && (!Number.isInteger(parsedDuration) || parsedDuration < 0)) {
      setError('Duration must be a whole number of seconds.');
      setSaving(false);
      return;
    }
    try {
      if (libraryId !== currentLibraryId) {
        const target = libraryOptions.find((option) => option.id === libraryId);
        const incompatible = Boolean(
          item.seriesId &&
            target &&
            target.builtinType !== 'tv-series' &&
            target.builtinType !== 'anime',
        );
        if (incompatible && !window.confirm('This item belongs to a series. Moving it to this library will detach it from the series. Continue?')) {
          setError('Library change cancelled. The item and its series relationship were preserved.');
          return;
        }
        await assignItemToLibrary(item.id, libraryId, incompatible);
      }
      await updateItem(item.id, {
        title,
        description,
        thumbnailUrl,
        creator,
        durationSeconds: parsedDuration,
        watchStatus,
        notes,
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-item-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-5 text-card-foreground shadow-lg"
      >
        <h2 id="edit-item-title" className="text-lg font-semibold">Edit video</h2>
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Title</span>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Thumbnail URL</span>
              <Input value={thumbnailUrl} onChange={(event) => setThumbnailUrl(event.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Creator</span>
              <Input value={creator} onChange={(event) => setCreator(event.target.value)} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Duration (seconds)</span>
              <Input
                inputMode="numeric"
                value={durationSeconds}
                onChange={(event) => setDurationSeconds(event.target.value)}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Library</span>
              <select
                aria-label="Library"
                value={libraryId}
                onChange={(event) => setLibraryId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {libraryOptions.map((library) => (
                  <option key={library.id} value={library.id}>
                    {library.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Watch status</span>
              <select
                value={watchStatus}
                onChange={(event) => setWatchStatus(event.target.value as WatchStatus)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                {WATCH_STATUSES.map((value) => <option key={value} value={value}>{value.replaceAll('-', ' ')}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Personal notes</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
        </div>
      </form>
    </div>
  );
}
