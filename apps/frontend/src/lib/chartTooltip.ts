import type { CSSProperties } from 'react';

// Recharts draws its tooltip with a fixed white box. These styles take the colours of the page
// instead, so the box is dark with light text in the dark theme and light with dark text otherwise.
const box: CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  color: 'var(--text)',
};

export const TOOLTIP_STYLES = {
  // Above the legend: where the two meet, the description of the point is the one that is read.
  wrapperStyle: { zIndex: 1000 },
  contentStyle: box,
  labelStyle: { color: 'var(--text)' },
  itemStyle: { color: 'var(--text)' },
} as const;
