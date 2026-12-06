// Errors that happen outside what React draws (a promise nobody awaited, a callback of the
// browser) never reach an error boundary. They are written to the console in one format, so that
// they are not lost; the page keeps working. Returns the function that takes the handlers off.
export function installGlobalErrorHandlers(
  target: Window = window,
  report: (message: string, error: unknown) => void = (message, error) => console.error(message, error),
): () => void {
  const onError = (event: ErrorEvent) => report('Uncaught error', event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => report('Unhandled promise rejection', event.reason);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
