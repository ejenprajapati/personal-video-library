import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { updatePreferences } from '../db/services/preferences';
import { usePreferences } from '../hooks/useItems';
import {
  exportBackupJson,
  importBackupJson,
  previewBackupImport,
} from '../services/backup/backupService';
import { exportLibraryCsv } from '../services/backup/csv';
import { downloadTextFile } from '../services/backup/download';
import type { BackupPreview, ImportMode, ImportReport } from '../services/backup/types';

interface BackupDialogProps {
  open: boolean;
  onClose: () => void;
}

function dateSlug(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export default function BackupDialog({ open, onClose }: BackupDialogProps) {
  const preferences = usePreferences();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [rawJson, setRawJson] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [replaceConfirmText, setReplaceConfirmText] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);

  if (!open) return null;

  const resetImport = () => {
    setRawJson(null);
    setFileName(null);
    setPreview(null);
    setImportMode('merge');
    setReplaceConfirmText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleExportJson = async () => {
    setBusy(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const result = await exportBackupJson();
      const exportedName = `personal-video-library-backup-${dateSlug()}.json`;
      downloadTextFile(result.json, exportedName, 'application/json');
      await updatePreferences({ lastExportedAt: Date.now() }).catch(() => undefined);
      setStatusMessage(
        `Exported JSON backup (${result.counts.items} items, ${result.counts.libraries} libraries, ${result.counts.collections} collections, ${result.counts.tags} tags, ${result.counts.series} series, ${result.counts.savedViews} views).`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'JSON export failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setBusy(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const csv = await exportLibraryCsv();
      const exportedName = `personal-video-library-${dateSlug()}.csv`;
      downloadTextFile(csv, exportedName, 'text/csv;charset=utf-8');
      setStatusMessage('Exported CSV inventory.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'CSV export failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setStatusMessage(null);
    setErrorMessage(null);
    setReport(null);
    setReplaceConfirmText('');
    setImportMode('merge');
    if (!file) {
      resetImport();
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const result = await previewBackupImport(text);
      setRawJson(text);
      setFileName(file.name);
      setPreview(result);
    } catch (error) {
      resetImport();
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not read backup file.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyImport = async () => {
    if (!rawJson || !preview?.valid) return;
    if (importMode === 'replace' && replaceConfirmText.trim() !== 'REPLACE') {
      setErrorMessage('Type REPLACE to confirm replacing your existing library.');
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const result = await importBackupJson(rawJson, importMode);
      setReport(result);
      resetImport();
      setStatusMessage(
        importMode === 'replace'
          ? `Library replaced with ${result.importedItems} items.`
          : `Merged backup: ${result.importedItems} imported, ${result.skippedDuplicateItems} duplicates skipped.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Import failed. Existing data was not changed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const lastExportLabel = preferences?.lastExportedAt
    ? new Date(preferences.lastExportedAt).toLocaleString()
    : 'No export recorded yet';

  const replaceBlocked =
    importMode === 'replace' &&
    (!preview?.canReplace || replaceConfirmText.trim() !== 'REPLACE');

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
        aria-labelledby="backup-dialog-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-lg border border-border bg-card p-5 text-card-foreground shadow-xl sm:rounded-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="backup-dialog-title" className="text-lg font-semibold">
              Backup &amp; Restore
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Export your complete library as JSON for lossless restoration, or
              as CSV for spreadsheets. Last JSON export: {lastExportLabel}.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close backup dialog"
            onClick={onClose}
            autoFocus
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {statusMessage && (
          <p
            role="status"
            className="mt-3 flex items-start gap-2 rounded-md border border-border bg-accent/40 px-3 py-2 text-xs text-success"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{statusMessage}</span>
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{errorMessage}</span>
          </p>
        )}

        <section
          aria-label="Export library"
          className="mt-4 space-y-3 rounded-md border border-border p-3"
        >
          <h3 className="text-sm font-medium">Export</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handleExportJson()}
            >
              <Download className="size-4" aria-hidden />
              Export JSON
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void handleExportCsv()}
            >
              <FileSpreadsheet className="size-4" aria-hidden />
              Export CSV
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            JSON includes items, libraries, saved views, collections, tags,
            series, episode details, watch statuses, notes, and preferences. CSV
            is a read-only spreadsheet inventory.
          </p>
        </section>

        <section
          aria-label="Import backup"
          className="mt-4 space-y-3 rounded-md border border-border p-3"
        >
          <h3 className="text-sm font-medium">Import JSON</h3>
          <label className="block text-xs">
            <span className="mb-1 block font-medium text-muted-foreground">
              Choose backup file
            </span>
            <input
              ref={fileInputRef}
              aria-label="Backup JSON file"
              type="file"
              accept=".json,application/json"
              onChange={(event) => void handleFileChange(event)}
              className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
            />
          </label>

          {preview && !preview.valid && (
            <div
              role="alert"
              className="space-y-1.5 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <p className="font-medium">
                {fileName ?? 'Backup file'} failed validation — nothing was changed.
              </p>
              <ul className="list-disc space-y-0.5 pl-4">
                {preview.errors.slice(0, 10).map((err, index) => (
                  <li key={index}>{err}</li>
                ))}
                {preview.errors.length > 10 && (
                  <li>…and {preview.errors.length - 10} more error(s).</li>
                )}
              </ul>
            </div>
          )}

          {preview?.valid && preview.counts && (
            <div className="space-y-3 rounded-md border border-border bg-accent/20 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">
                  Ready to import: {fileName} (backup v{preview.sourceVersion})
                </p>
                {preview.exportedAt && (
                  <span className="text-muted-foreground">
                    Exported {new Date(preview.exportedAt).toLocaleString()}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <p>Items: {preview.counts.items}</p>
                <p>Libraries: {preview.counts.libraries}</p>
                <p>Collections: {preview.counts.collections}</p>
                <p>Tags: {preview.counts.tags}</p>
                <p>Series: {preview.counts.series}</p>
                <p>Saved views: {preview.counts.savedViews}</p>
                <p>New items: {preview.newItems ?? 0}</p>
                <p>Duplicates: {preview.duplicateItems ?? 0}</p>
              </div>

              {preview.warnings.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-warning">
                  {preview.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              )}

              <fieldset className="space-y-1.5">
                <legend className="font-medium text-foreground">Import strategy</legend>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="radio"
                    name="import-mode"
                    value="merge"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Merge</strong> (recommended) — keeps existing items,
                    skips duplicate URLs, and preserves current preferences.
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="radio"
                    name="import-mode"
                    value="replace"
                    disabled={!preview.canReplace}
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Replace</strong> — clears the current library and
                    restores this backup atomically.
                  </span>
                </label>
              </fieldset>

              {importMode === 'replace' && (
                <div className="space-y-2 rounded-md border border-destructive-muted-border bg-destructive-muted-bg/40 p-3">
                  <p className="font-medium text-foreground">
                    This will permanently replace your current library with the
                    backup contents.
                  </p>
                  <label className="block">
                    <span className="mb-1 block text-muted-foreground">
                      Type <strong>REPLACE</strong> to confirm
                    </span>
                    <Input
                      aria-label="Confirm replace"
                      value={replaceConfirmText}
                      onChange={(event) => setReplaceConfirmText(event.target.value)}
                      placeholder="REPLACE"
                    />
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={resetImport}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={importMode === 'replace' ? 'mutedDestructive' : 'default'}
                  disabled={busy || replaceBlocked}
                  onClick={() => void handleApplyImport()}
                >
                  <Upload className="size-4" aria-hidden />
                  {importMode === 'replace' ? 'Replace library' : 'Merge backup'}
                </Button>
              </div>
            </div>
          )}

          {report && (
            <div
              role="status"
              aria-label="Import report"
              className="space-y-1 rounded-md border border-border bg-accent/20 p-3 text-xs"
            >
              <p className="font-medium text-foreground">
                Import summary ({report.mode})
              </p>
              <p>
                Items: {report.importedItems} imported, {report.skippedDuplicateItems} duplicates skipped
              </p>
              <p>
                Libraries: {report.librariesAdded} added, {report.librariesReused} reused · Views: {report.savedViewsAdded} added, {report.savedViewsReused} reused
              </p>
              <p>
                Collections: {report.collectionsAdded} added, {report.collectionsReused} reused · Tags: {report.tagsAdded} added, {report.tagsReused} reused · Series: {report.seriesAdded} added, {report.seriesReused} reused
              </p>
              <p>
                Links added: {report.itemTagsAdded} tag links, {report.itemCollectionsAdded} collection links
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
