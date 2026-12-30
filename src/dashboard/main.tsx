import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { db } from '../db/database';
import DatabaseErrorFallback from '../components/DatabaseErrorFallback';
import { formatDatabaseOpenError } from '../utils/dbError';
import { bootstrapTheme } from '../hooks/useTheme';
import DashboardApp from './DashboardApp';

// Apply the stored theme before first paint to avoid a wrong-theme flash.
// Catch database open/version errors (DATABASE_SCHEMA §9) so an older build
// opening a newer DB displays a clear update message instead of crashing.
async function start(): Promise<void> {
  const root = createRoot(document.getElementById('root')!);
  try {
    await db.open();
  } catch (error) {
    root.render(
      <StrictMode>
        <DatabaseErrorFallback message={formatDatabaseOpenError(error)} />
      </StrictMode>,
    );
    return;
  }
  await bootstrapTheme();
  root.render(
    <StrictMode>
      <DashboardApp />
    </StrictMode>,
  );
}

void start();
