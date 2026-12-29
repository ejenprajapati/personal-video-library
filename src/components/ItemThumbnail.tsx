import { useState } from 'react';
import { youtubeThumbnailUrl } from '../services/metadata/providers/youtube';
import type { SavedItem } from '../types/entities';
import { parseHttpUrl } from '../utils/url';
import { cn } from '../utils/cn';

interface ItemThumbnailProps {
  item: Pick<SavedItem, 'thumbnailUrl' | 'originalUrl' | 'sourceName' | 'title'>;
  className?: string;
}

/**
 * Dashboard card thumbnail with graceful degradation (Phase 2.1):
 * stored thumbnail URL → YouTube URL-derived fallback (existing records
 * saved before thumbnails were captured) → source placeholder. A failed
 * image load swaps to the placeholder instead of a broken-image icon,
 * and the aspect-ratio box is constant so cards never shift layout.
 * The image is lazy-loaded by URL only — bytes are never downloaded
 * or stored by the extension.
 */
export default function ItemThumbnail({ item, className }: ItemThumbnailProps) {
  const stored = item.thumbnailUrl && parseHttpUrl(item.thumbnailUrl) ? item.thumbnailUrl : undefined;
  const src = stored ?? youtubeThumbnailUrl(item.originalUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div
        aria-hidden
        className={cn(
          'flex aspect-video w-full items-center justify-center rounded-md bg-muted text-lg font-semibold',
          className,
        )}
      >
        {item.sourceName.charAt(0)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={cn('aspect-video w-full rounded-md object-cover', className)}
    />
  );
}
