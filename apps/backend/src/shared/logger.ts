// The one place that prints. Render collects stdout and stderr and stamps every line itself, so
// the lines carry no timestamp of their own.
export const logger = {
  info(message: string): void {
    console.log(message);
  },

  warn(message: string): void {
    console.warn(message);
  },

  error(message: string, error?: unknown): void {
    console.error(message, error);
  },
};
