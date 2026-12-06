import type { RequestHandler } from 'express';

type Write = (line: string) => void;

// One line per answered request: method, path, status and how long it took. Only the path is
// logged (never the query string, headers or body), so ids, tokens and passwords stay out of the
// logs. The health check is skipped because the platform calls it every few seconds.
export function requestLogger(write: Write): RequestHandler {
  return (req, res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
      write(
        `${req.method} ${req.originalUrl.split('?')[0] ?? ''} ${res.statusCode} ${Math.round(elapsedMs)}ms`,
      );
    });
    next();
  };
}
