import { hostnameLabel } from '../../utils/text';

export interface SourceIdentity {
  sourceKey: string;
  sourceName: string;
  sourceHostname: string;
}

interface SourceRegistryEntry {
  key: string;
  name: string;
  /** Hostname suffixes; matches the host itself or any subdomain of it. */
  suffixes: string[];
}

/** Known-source registry (ARCHITECTURE §4.6). One tested pattern at a time;
 * unknown hosts fall back to generic hostname derivation below. */
const REGISTRY: SourceRegistryEntry[] = [
  {
    key: 'youtube',
    name: 'YouTube',
    suffixes: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
  },
  { key: 'netflix', name: 'Netflix', suffixes: ['netflix.com'] },
  { key: 'vimeo', name: 'Vimeo', suffixes: ['vimeo.com'] },
  { key: 'twitch', name: 'Twitch', suffixes: ['twitch.tv'] },
];

function matchesSuffix(hostname: string, suffix: string): boolean {
  return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

/** Derive the source identity for a URL. Pure; never throws for valid URLs. */
export function deriveSource(url: URL): SourceIdentity {
  const hostname = url.hostname.toLowerCase();
  for (const entry of REGISTRY) {
    if (entry.suffixes.some((suffix) => matchesSuffix(hostname, suffix))) {
      return {
        sourceKey: entry.key,
        sourceName: entry.name,
        sourceHostname: hostname.replace(/^www\./, ''),
      };
    }
  }
  const sourceHostname = hostname.replace(/^www\./, '');
  return {
    sourceKey: sourceHostname,
    sourceName: hostnameLabel(hostname),
    sourceHostname,
  };
}
