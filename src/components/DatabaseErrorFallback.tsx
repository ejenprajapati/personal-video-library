export default function DatabaseErrorFallback({ message }: { message: string }) {
  return (
    <main
      role="alert"
      className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center"
    >
      <h1 className="text-lg font-semibold text-foreground">
        Unable to open Personal Video Library
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-4 rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent"
      >
        Reload
      </button>
    </main>
  );
}
