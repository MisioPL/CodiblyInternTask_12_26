import { useEffect, useRef, type ReactNode } from 'react';

// The confirmation of something that was done. It takes the focus when it appears: the button that
// was used may be gone (a cancelled reservation) or far from the message, and a keyboard or
// screen-reader user would otherwise be left on nothing.
export function SuccessMessage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <p ref={ref} role="status" tabIndex={-1} className="success">
      {children}
    </p>
  );
}
