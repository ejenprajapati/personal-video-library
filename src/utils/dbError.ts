export function formatDatabaseOpenError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'VersionError') {
    return 'This version of Personal Video Library is older than your saved database. Please update the extension to open your library safely.';
  }
  return 'Could not open your local library database. Please reload the extension or check browser storage permissions.';
}
