export class UnauthorizedError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}
