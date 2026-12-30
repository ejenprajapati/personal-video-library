import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  createCustomLibrary,
  deleteCustomLibrary,
  ensureDefaultLibrariesAndViews,
  renameLibrary,
  reorderLibraries,
  setLibraryVisible,
  updateCustomLibrary,
  type AssociatedBuiltinType,
} from '../db/services/libraries';
import { UNCATEGORIZED_LIBRARY_ID } from '../db/defaultLibraries';
import { useLibrariesWithCounts } from '../hooks/useItems';

const BASE_TYPE_OPTIONS: Array<{ value: AssociatedBuiltinType; label: string }> = [
  { value: 'video', label: 'Video' },
  { value: 'movie', label: 'Movie' },
  { value: 'tv-series', label: 'TV Series' },
  { value: 'anime', label: 'Anime' },
  { value: 'playlist', label: 'Playlist' },
  { value: 'bookmark', label: 'Bookmark' },
];

const BASE_TYPE_LABELS = new Map(
  BASE_TYPE_OPTIONS.map((option) => [option.value, option.label]),
);

interface ManageLibrariesDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function ManageLibrariesDialog({
  open,
  onClose,
}: ManageLibrariesDialogProps) {
  const libraries = useLibrariesWithCounts(true);
  const [newName, setNewName] = useState('');
  const [newBaseType, setNewBaseType] = useState<AssociatedBuiltinType>('video');
  const [newDescription, setNewDescription] = useState('');
  const [message, setMessage] = useState<{ kind: 'error' | 'status'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editBaseType, setEditBaseType] = useState<AssociatedBuiltinType>('video');

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState<string>(UNCATEGORIZED_LIBRARY_ID);

  useEffect(() => {
    if (!open) return;
    void ensureDefaultLibrariesAndViews().catch(() => undefined);
  }, [open]);

  if (!open) return null;

  const list = libraries ?? [];
  const deletingLibrary = list.find((library) => library.id === deletingId) ?? null;
  const destinationOptions = deletingLibrary
    ? list.filter((library) => library.id !== deletingLibrary.id)
    : [];

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Library operation failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await createCustomLibrary({
        name: newName,
        builtinType: newBaseType,
        description: newDescription,
      });
      setNewName('');
      setNewDescription('');
      setNewBaseType('video');
      setMessage({ kind: 'status', text: 'Custom library created.' });
    });
  };

  const startEdit = (library: (typeof list)[number]) => {
    setDeletingId(null);
    setEditingId(library.id);
    setEditName(library.name);
    setEditDescription(library.description ?? '');
    setEditBaseType(library.builtinType);
    setMessage(null);
  };

  const handleSaveEdit = (event: React.FormEvent, library: (typeof list)[number]) => {
    event.preventDefault();
    void run(async () => {
      if (library.kind === 'custom') {
        await updateCustomLibrary(library.id, {
          name: editName,
          description: editDescription,
          builtinType: editBaseType,
        });
      } else {
        await renameLibrary(library.id, editName);
      }
      setEditingId(null);
      setMessage({ kind: 'status', text: 'Library updated.' });
    });
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const ids = list.map((library) => library.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    void run(() => reorderLibraries(ids));
  };

  const openDelete = (library: (typeof list)[number]) => {
    setEditingId(null);
    setDeletingId(library.id);
    const fallback = list.some((entry) => entry.id === UNCATEGORIZED_LIBRARY_ID)
      ? UNCATEGORIZED_LIBRARY_ID
      : list.find((entry) => entry.id !== library.id)?.id ?? '';
    setDestinationId(fallback);
    setMessage(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingLibrary) return;
    void run(async () => {
      const moved = await deleteCustomLibrary(deletingLibrary.id, destinationId);
      const destinationName =
        list.find((entry) => entry.id === destinationId)?.name ?? 'destination';
      setDeletingId(null);
      setMessage({
        kind: 'status',
        text:
          moved === 0
            ? `Deleted "${deletingLibrary.name}".`
            : `Moved ${moved} ${moved === 1 ? 'item' : 'items'} to ${destinationName} and deleted "${deletingLibrary.name}".`,
      });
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
        aria-labelledby="manage-libraries-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="manage-libraries-title" className="text-lg font-semibold">
              Manage libraries
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Each saved item belongs to one primary library. Hiding a library
              keeps all items and assignments intact.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close manage libraries"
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
          onSubmit={handleCreate}
          className="mt-4 space-y-3 rounded-md border border-border p-3"
        >
          <h3 className="text-sm font-medium">Create custom library</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">Name</span>
              <Input
                aria-label="New library name"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="e.g. Programming Tutorials"
                required
              />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block font-medium text-muted-foreground">
                Base classification
              </span>
              <select
                aria-label="Base classification"
                value={newBaseType}
                onChange={(event) =>
                  setNewBaseType(event.target.value as AssociatedBuiltinType)
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                {BASE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs">
            <span className="mb-1 block font-medium text-muted-foreground">
              Description (optional)
            </span>
            <Input
              aria-label="Library description"
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              placeholder="Short note about what belongs here"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Items are only assigned explicitly — nothing is moved automatically.
            </p>
            <Button type="submit" size="sm" disabled={busy}>
              Create library
            </Button>
          </div>
        </form>

        <section aria-label="Libraries list" className="mt-4 space-y-2">
          <h3 className="text-sm font-medium">All libraries</h3>
          {libraries === undefined ? (
            <p className="text-xs text-muted-foreground">Loading libraries…</p>
          ) : (
            <ul className="space-y-2">
              {list.map((library, index) => {
                const isUncategorized = library.id === UNCATEGORIZED_LIBRARY_ID;
                const isEditing = editingId === library.id;
                const isDeleting = deletingId === library.id;
                const kindLabel = isUncategorized
                  ? 'System'
                  : library.kind === 'builtin'
                    ? 'Built-in'
                    : 'Custom';
                return (
                  <li
                    key={library.id}
                    className="rounded-md border border-border p-3 text-sm"
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(event) => handleSaveEdit(event, library)}
                        className="space-y-2"
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="block text-xs">
                            <span className="mb-1 block font-medium text-muted-foreground">
                              Name
                            </span>
                            <Input
                              aria-label="Edit library name"
                              value={editName}
                              onChange={(event) => setEditName(event.target.value)}
                              autoFocus
                              required
                            />
                          </label>
                          {library.kind === 'custom' && (
                            <label className="block text-xs">
                              <span className="mb-1 block font-medium text-muted-foreground">
                                Base classification
                              </span>
                              <select
                                aria-label="Edit base classification"
                                value={editBaseType}
                                onChange={(event) =>
                                  setEditBaseType(event.target.value as AssociatedBuiltinType)
                                }
                                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                              >
                                {BASE_TYPE_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                        {library.kind === 'custom' && (
                          <label className="block text-xs">
                            <span className="mb-1 block font-medium text-muted-foreground">
                              Description (optional)
                            </span>
                            <Input
                              aria-label="Edit library description"
                              value={editDescription}
                              onChange={(event) => setEditDescription(event.target.value)}
                            />
                          </label>
                        )}
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" disabled={busy}>
                            Save
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{library.name}</span>
                            <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] text-accent-foreground">
                              {kindLabel}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {library.itemCount}{' '}
                              {library.itemCount === 1 ? 'item' : 'items'}
                            </span>
                            {!library.visible && !isUncategorized && (
                              <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                Hidden
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Base type: {BASE_TYPE_LABELS.get(library.builtinType) ?? library.builtinType}
                            {library.description ? ` · ${library.description}` : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label={`Move ${library.name} up`}
                            title="Move up"
                            disabled={busy || index === 0}
                            onClick={() => handleMove(index, -1)}
                          >
                            <ArrowUp className="size-4" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label={`Move ${library.name} down`}
                            title="Move down"
                            disabled={busy || index === list.length - 1}
                            onClick={() => handleMove(index, 1)}
                          >
                            <ArrowDown className="size-4" aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label={`Edit ${library.name}`}
                            title={library.kind === 'custom' ? 'Edit library' : 'Rename library'}
                            disabled={busy}
                            onClick={() => startEdit(library)}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          {!isUncategorized && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 px-2 text-xs"
                              disabled={busy}
                              aria-label={
                                library.visible
                                  ? `Hide ${library.name}`
                                  : `Restore ${library.name}`
                              }
                              onClick={() =>
                                void run(() =>
                                  setLibraryVisible(library.id, !library.visible).then(
                                    () => undefined,
                                  ),
                                )
                              }
                            >
                              {library.visible ? (
                                <>
                                  <EyeOff className="size-3.5" aria-hidden /> Hide
                                </>
                              ) : (
                                <>
                                  <Eye className="size-3.5" aria-hidden /> Restore
                                </>
                              )}
                            </Button>
                          )}
                          {library.kind === 'custom' && (
                            <Button
                              type="button"
                              size="icon"
                              variant="mutedDestructive"
                              className="size-8"
                              aria-label={`Delete ${library.name}`}
                              title="Delete"
                              disabled={busy}
                              onClick={() => openDelete(library)}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {isDeleting && deletingLibrary && (
                      <div
                        role="alertdialog"
                        aria-label={`Confirm delete ${deletingLibrary.name}`}
                        className="mt-3 space-y-2 rounded-md border border-destructive-muted-border bg-destructive-muted-bg/40 p-3 text-xs"
                      >
                        <p className="font-medium text-foreground">
                          Delete &ldquo;{deletingLibrary.name}&rdquo;?
                        </p>
                        <p className="text-muted-foreground">
                          {deletingLibrary.itemCount === 0
                            ? 'This library currently has 0 items. Choose a fallback destination to confirm deletion.'
                            : `${deletingLibrary.itemCount} ${deletingLibrary.itemCount === 1 ? 'item' : 'items'} will be moved to the destination library below. No saved items will be deleted.`}
                        </p>
                        <label className="block">
                          <span className="mb-1 block font-medium text-muted-foreground">
                            Move existing items to
                          </span>
                          <select
                            aria-label="Destination library"
                            value={destinationId}
                            onChange={(event) => setDestinationId(event.target.value)}
                            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                          >
                            {destinationOptions.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="flex justify-end gap-2 pt-1">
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
                            disabled={busy || !destinationId}
                            onClick={handleConfirmDelete}
                          >
                            Delete library
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
