import { useEffect, useState } from 'react';
import { MINUTE_MS } from './time';

// The current time, refreshed every `intervalMs`, so that what depends on "now" (what is over, what
// is in progress) moves on without the page being touched.
export function useNow(intervalMs = MINUTE_MS): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
