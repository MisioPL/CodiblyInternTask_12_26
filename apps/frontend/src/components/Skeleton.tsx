// A grey placeholder while data loads. The text is for screen readers and stays in the DOM.
export function Skeleton({ label, height = 80 }: { label: string; height?: number }) {
  return (
    <div role="status" aria-busy="true" className="skeleton" style={{ height }}>
      <span className="visually-hidden">{label}</span>
    </div>
  );
}
