import type { ContentType, ExtractedMetadata } from '../../../types/entities';
import { cleanText } from '../../../utils/text';

export function isYouTubeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube.com') ||
    host.endsWith('.youtube-nocookie.com')
  );
}

/** Strip YouTube's trailing " - YouTube" page-title suffix (repeatedly). */
export function cleanYouTubeTitle(title: string): string {
  let cleaned = title;
  for (;;) {
    const next = cleaned.replace(/\s*-\s*YouTube\s*$/i, '').trim();
    if (next === cleaned) return cleaned;
    cleaned = next;
  }
}

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/** Extract the video ID from any supported YouTube URL format
 * (watch, shorts, live, youtu.be). Returns null for non-video URLs. */
export function youtubeVideoId(url: URL): string | null {
  if (!isYouTubeHost(url.hostname)) return null;
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = segments[0] ?? null;
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else if (segments[0] === 'shorts' || segments[0] === 'live') {
    id = segments[1] ?? null;
  }
  return id && YOUTUBE_ID_PATTERN.test(id) ? id : null;
}

/**
 * Deterministic thumbnail URL for a YouTube video page. `hqdefault.jpg`
 * exists for every public video (unlike maxresdefault), making it the
 * safe provider fallback when page metadata provides no thumbnail.
 * Pure URL derivation from the video ID — no network request is made
 * by this function; the dashboard <img> loads it lazily like any other
 * thumbnail URL (no bytes are downloaded or stored by the extension).
 */
export function youtubeThumbnailUrl(input: string | URL): string | undefined {
  let url: URL;
  try {
    url = typeof input === 'string' ? new URL(input) : input;
  } catch {
    return undefined;
  }
  const id = youtubeVideoId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : undefined;
}

export function youtubeContentTypeHint(url: URL): ContentType | undefined {
  if (!isYouTubeHost(url.hostname)) return undefined;
  const path = url.pathname.toLowerCase();
  if (path.startsWith('/playlist') || url.searchParams.has('list')) return 'playlist';
  if (
    path.startsWith('/watch') ||
    path.startsWith('/shorts/') ||
    path.startsWith('/live/') ||
    url.hostname.toLowerCase() === 'youtu.be'
  ) {
    return 'video';
  }
  return undefined;
}

/**
 * YouTube provider supplement: fills gaps in the generic result and cleans
 * the title. Never overrides a structured-data (JSON-LD) title, description,
 * thumbnail, creator, or duration — the caller merges with that rule.
 */
export function youtubeMetadata(
  doc: Document,
  url: URL,
  generic: ExtractedMetadata,
): ExtractedMetadata {
  if (!isYouTubeHost(url.hostname)) return {};
  const out: ExtractedMetadata = {};

  if (generic.title) {
    const cleaned = cleanYouTubeTitle(generic.title);
    if (cleaned !== generic.title) out.title = cleaned;
  }
  if (!generic.creator) {
    const channelEl = doc.querySelector(
      'ytd-channel-name #text, #channel-name a, #owner #channel-name',
    );
    const creator = cleanText(channelEl?.textContent);
    if (creator) out.creator = creator;
  }
  // Gap-fill only: page-supplied metadata (JSON-LD/OG) always wins. The
  // derived hqdefault URL covers pages where extraction is unavailable
  // or the site omits og:image.
  if (!generic.thumbnailUrl) {
    const derived = youtubeThumbnailUrl(url);
    if (derived) out.thumbnailUrl = derived;
  }
  const hint = youtubeContentTypeHint(url);
  if (hint) out.contentTypeHint = hint;
  return out;
}
