import { render, screen, waitFor } from '@testing-library/react';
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
});
