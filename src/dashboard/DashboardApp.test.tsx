import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DashboardApp from './DashboardApp';
import { db } from '../db/database';
import { saveManualUrl } from '../db/services/items';

/**
 * Regression coverage for the Phase 2 organize panel: opening it must
 * render tag suggestions without crashing (the liveQuery preferences
 * querier must stay read-only — see queryPreferences).
 */
describe('DashboardApp organization', () => {
  it('opens the organize panel with smart-tag suggestions', async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await saveManualUrl({
      url: 'https://example.com/python-django-course',
      title: 'Complete Python Django REST API Tutorial',
    });
    render(<DashboardApp />);
    const button = await screen.findByRole('button', { name: /organize/i });
    button.click();
    await waitFor(() => {
      expect(screen.getByText('Tags')).toBeTruthy();
    });
    await waitFor(
      () => {
        expect(
          screen.getByRole('button', { name: /accept suggestion python/i }),
        ).toBeTruthy();
      },
      { timeout: 3000 },
    );
  });

  it('manual dashboard save auto-opens the organize panel with suggestions', async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    render(<DashboardApp />);
    const urlInput = await screen.findByLabelText('Video URL');
    fireEvent.change(urlInput, {
      target: { value: 'https://example.com/manual-python-course' },
    });
    fireEvent.change(screen.getByLabelText('Title (optional)'), {
      target: { value: 'Python Django Tutorial for Beginners' },
    });
    fireEvent.submit(urlInput.closest('form')!);

    await waitFor(
      () => {
        expect(
          screen.getByRole('button', { name: /accept suggestion python/i }),
        ).toBeTruthy();
      },
      { timeout: 3000 },
    );
  });
});
