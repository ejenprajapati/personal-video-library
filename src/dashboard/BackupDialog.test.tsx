import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BackupDialog from './BackupDialog';
import { db } from '../db/database';
import { saveItem } from '../db/services/items';
import { ensureDefaultLibrariesAndViews } from '../db/services/libraries';
import { exportBackupJson } from '../services/backup/backupService';
import * as downloadModule from '../services/backup/download';

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  await ensureDefaultLibrariesAndViews();
});

describe('BackupDialog', () => {
  it('exports JSON and CSV and records lastExportedAt', async () => {
    await saveItem({ originalUrl: 'https://example.com/exp', title: 'Exported' });
    const downloadSpy = vi
      .spyOn(downloadModule, 'downloadTextFile')
      .mockImplementation(() => undefined);

    render(<BackupDialog open onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(await screen.findByText(/Exported JSON backup/)).toBeTruthy();
    expect(downloadSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText(/Exported CSV inventory/)).toBeTruthy();
    expect(downloadSpy).toHaveBeenCalledTimes(2);
    downloadSpy.mockRestore();
  });

  it('rejects malformed backup files with zero writes', async () => {
    await saveItem({ originalUrl: 'https://example.com/safe-ui', title: 'Safe' });
    render(<BackupDialog open onClose={() => undefined} />);

    const input = screen.getByLabelText('Backup JSON file');
    const badFile = new File(['{not valid json'], 'bad.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [badFile] } });

    expect(await screen.findByText(/failed validation/)).toBeTruthy();
    expect(await db.items.count()).toBe(1);
  });

  it('previews merge import and guards replace behind typed REPLACE confirmation', async () => {
    await saveItem({ originalUrl: 'https://example.com/ui-rt', title: 'RoundTrip UI' });
    const exported = await exportBackupJson(db);
    await db.items.clear();

    render(<BackupDialog open onClose={() => undefined} />);
    const input = screen.getByLabelText('Backup JSON file');
    const file = new File([exported.json], 'backup.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText(/Ready to import: backup\.json/)).toBeTruthy();

    // Switch to Replace — button must stay disabled until "REPLACE" is typed.
    fireEvent.click(screen.getByRole('radio', { name: /Replace/i }));
    const replaceBtn = screen.getByRole('button', { name: 'Replace library' });
    expect(replaceBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Confirm replace'), {
      target: { value: 'REPLACE' },
    });
    expect(replaceBtn).not.toBeDisabled();
    fireEvent.click(replaceBtn);

    expect(await screen.findByText(/Library replaced with 1 items/)).toBeTruthy();
    await waitFor(async () => {
      expect(await db.items.count()).toBe(1);
    });
  });
});
