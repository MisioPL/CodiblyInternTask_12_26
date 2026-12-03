import type { ErrorRequestHandler, RequestHandler } from 'express';
import { logger } from '../logger.js';
import { IntegrationError } from './IntegrationError.js';

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  const body: ApiErrorBody = { code: 'NOT_FOUND', message: 'Resource not found' };
  res.status(404).json(body);
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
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

  if (isMalformedBody(error)) {
    const body: ApiErrorBody = { code: 'VALIDATION_ERROR', message: 'Malformed request body' };
    res.status(400).json(body);
    return;
  }

  logger.error('Unexpected error', error);
  const body: ApiErrorBody = { code: 'INTERNAL_ERROR', message: 'Unexpected server error' };
  res.status(500).json(body);
};

function isMalformedBody(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.parse.failed'
  );
}
