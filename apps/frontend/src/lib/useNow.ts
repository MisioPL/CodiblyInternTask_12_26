import { useEffect, useState } from 'react';

// The current time, refreshed every `intervalMs`, so that what depends on "now" (what is over, what
// is in progress) moves on without the page being touched.
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
