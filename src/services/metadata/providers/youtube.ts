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
  const hint = youtubeContentTypeHint(url);
  if (hint) out.contentTypeHint = hint;
  return out;
}
