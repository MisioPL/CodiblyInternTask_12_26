import type { ReactNode } from 'react';

// The chart is a picture for a screen reader; this is the same numbers as a table, not drawn.
// The table sits in a box that is clipped: a table itself ignores a 1 px size and would stretch the page.
export function HiddenTable({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="visually-hidden">
      <table>
        <caption>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
