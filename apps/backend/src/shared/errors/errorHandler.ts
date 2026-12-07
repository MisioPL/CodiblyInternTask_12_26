import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../logger.js';
import { ConflictError } from './ConflictError.js';
import { DomainError } from './DomainError.js';
import { IntegrationError } from './IntegrationError.js';
import { NotFoundError } from './NotFoundError.js';
import { TooManyRequestsError } from './TooManyRequestsError.js';
import { UnauthorizedError } from './UnauthorizedError.js';

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = { code: 'NOT_FOUND', message: 'Resource not found' };
  res.status(404).json(body);
};

// Lets a layer that knows its own errors (the database, for example) turn them into an answer
// without this shared module knowing anything about that layer.
export type ErrorMapper = (error: unknown) => { status: number; body: ApiErrorBody } | undefined;

export const createErrorHandler =
  (mappers: readonly ErrorMapper[] = []): ErrorRequestHandler =>
  (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ZodError) {
      const body: ApiErrorBody = {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request parameters',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      };
      res.status(400).json(body);
      return;
    }

    if (error instanceof TooManyRequestsError) {
      const body: ApiErrorBody = { code: error.code, message: error.message };
      res.status(429).json(body);
      return;
    }

    if (error instanceof ConflictError) {
      const body: ApiErrorBody = {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined && { details: error.details }),
      };
      res.status(409).json(body);
      return;
    }

    if (error instanceof DomainError) {
      const body: ApiErrorBody = {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined && { details: error.details }),
      };
      res.status(422).json(body);
      return;
    }

    if (error instanceof UnauthorizedError) {
      const body: ApiErrorBody = { code: error.code, message: error.message };
      res.status(401).json(body);
      return;
    }

    if (error instanceof NotFoundError) {
      const body: ApiErrorBody = { code: 'NOT_FOUND', message: error.message };
      res.status(404).json(body);
      return;
    }

    if (error instanceof IntegrationError) {
      logger.error('Upstream error', error);
      const body: ApiErrorBody = {
        code: 'UPSTREAM_ERROR',
        message: 'Energy data provider is unavailable or returned invalid data',
      };
      res.status(502).json(body);
      return;
    }

    for (const map of mappers) {
      const mapped = map(error);
      if (mapped) {
        res.status(mapped.status).json(mapped.body);
        return;
      }
    }

    const rejected = rejectedBody(error);
    if (rejected) {
      res.status(rejected.status).json(rejected.body);
      return;
    }

    logger.error('Unexpected error', error);
    const body: ApiErrorBody = { code: 'INTERNAL_ERROR', message: 'Unexpected server error' };
    res.status(500).json(body);
  };

// What the body parser of Express reports about a body it refuses: it is the client's doing, so it
// is answered as such and not logged as a failure of the server. They all carry a `type`
// (entity.parse.failed, entity.too.large, encoding.unsupported, request.aborted, ...).
function rejectedBody(error: unknown): { status: number; body: ApiErrorBody } | undefined {
  if (typeof error !== 'object' || error === null || !('type' in error) || !('status' in error)) {
    return undefined;
  }
  if (typeof error.type !== 'string' || typeof error.status !== 'number') return undefined;

  if (error.status === 413) {
    return { status: 413, body: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large' } };
  }
  if (error.status === 415) {
    return {
      status: 415,
      body: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'The request body has an unsupported encoding' },
    };
  }
  if (error.status === 400) {
    return { status: 400, body: { code: 'VALIDATION_ERROR', message: 'Malformed request body' } };
  }
  return undefined;
}
