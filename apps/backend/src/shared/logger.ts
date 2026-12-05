export const logger = {
  warn(message: string): void {
    console.warn(message);
  },

  error(message: string, error?: unknown): void {
    console.error(message, error);
  },
};
