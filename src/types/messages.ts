/** Message contract between popup/dashboard, background worker, and the
 * content extractor (ARCHITECTURE §6.3). */

export type SaveSource =
  | 'popup'
  | 'keyboard'
  | 'context-menu-page'
  | 'context-menu-link'
  | 'dashboard-manual';

export interface SaveActiveTabRequest {
  type: 'PVL_SAVE_ACTIVE_TAB';
  requestId: string;
  source: SaveSource;
  /** Explicit user-requested metadata refresh on duplicate (FR-11):
   * updates extraction fields only, preserving user-owned data. */
  refresh?: boolean;
}

export interface SaveLinkRequest {
  type: 'PVL_SAVE_LINK';
  requestId: string;
  linkUrl: string;
  tabId?: number;
}

export interface PingRequest {
  type: 'PVL_PING';
}

export type WorkerRequest = SaveActiveTabRequest | SaveLinkRequest | PingRequest;

export interface MetadataMessage {
  type: 'PVL_METADATA';
  requestId: string;
  url: string;
  metadata: import('./entities').ExtractedMetadata;
}

export type SaveResult =
  | { status: 'saved'; requestId: string; itemId: string }
  | { status: 'duplicate'; requestId: string; itemId: string }
  | { status: 'error'; requestId: string; message: string };
