import { ExternalLink, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { SavedItem } from '../types/entities';
import { Button } from '../components/ui/button';
import ItemThumbnail from '../components/ItemThumbnail';
import { parseHttpUrl } from '../utils/url';

export interface SavedItemListViewProps {
  items: SavedItem[];
  tagNamesByItem: Map<string, string[]>;
  collectionNamesByItem: Map<string, string[]>;
  onOpen: (item: SavedItem) => void;
  libraryNameByItem?: Map<string, string>;
  onEdit: (item: SavedItem) => void;
  onDelete: (item: SavedItem) => void;
}

export default function SavedItemListView({
  items,
  tagNamesByItem,
  collectionNamesByItem,
  onOpen,
  onEdit,
  onDelete,
  libraryNameByItem,
}: SavedItemListViewProps) {
  return (
    <ul className="mt-4 space-y-2">
      {items.map((item) => (
        <li
          key={item.id}
          data-item-id={item.id}
          className="flex items-center gap-3 rounded-lg border border-border bg-card p-2 text-card-foreground"
        >
          <button
            type="button"
            className="h-16 w-28 shrink-0 overflow-hidden rounded-md"
            onClick={() => onOpen(item)}
            aria-label={`Open details for ${item.title}`}
          >
            <ItemThumbnail item={item} />
          </button>
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => onEdit(item)}
          >
            <p className="line-clamp-1 text-sm font-medium">{item.title}</p>
            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
              {item.sourceName} · {libraryNameByItem?.get(item.id) ?? (item.contentType === 'other' ? 'bookmark' : item.contentType)} · {item.watchStatus.replaceAll('-', ' ')}
              {tagNamesByItem.get(item.id)?.length
                ? ` · ${tagNamesByItem.get(item.id)!.slice(0, 3).join(', ')}`
                : ''}
              {collectionNamesByItem.get(item.id)?.length
                ? ` · ${collectionNamesByItem.get(item.id)!.slice(0, 2).join(', ')}`
                : ''}
            </p>
          </button>
          <div className="flex shrink-0 flex-nowrap items-center gap-1">
            {parseHttpUrl(item.originalUrl) && (
              <Button asChild size="icon" variant="outline" aria-label="Open original URL">
                <a href={item.originalUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                </a>
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onEdit(item)}
              aria-label={`Edit ${item.title}`}
              title="Edit"
            >
              <SlidersHorizontal aria-hidden />
            </Button>
            <Button
              size="icon"
              variant="mutedDestructive"
              className="h-8 w-8 px-0"
              onClick={() => onDelete(item)}
              aria-label={`Delete ${item.title}`}
              title="Delete"
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
