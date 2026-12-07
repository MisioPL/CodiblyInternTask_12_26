import { useId, useState, type ReactNode } from 'react';

interface CollapsibleProps {
  title: string;
  // The level of the heading the button sits in, so the outline of the page stays what it was.
  level: 2 | 3;
  // Id of the heading, for a region that is labelled by it.
  headingId?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  // Controlled use: the parent opens it (a booked window opens the reservation form).
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // False: the content is not rendered while closed (a calendar measures itself when it is drawn).
  // True: it stays, hidden, with whatever was typed in it.
  keepMounted?: boolean;
}

// A heading that folds its content away, like a group in a list of chats: a button with a chevron.
export function Collapsible({
  title,
  level,
  headingId,
  children,
  defaultOpen = true,
  open: controlled,
  onOpenChange,
  keepMounted = true,
}: CollapsibleProps) {
  const [inner, setInner] = useState(defaultOpen);
  const open = controlled ?? inner;
  const bodyId = useId();
  const Heading = level === 2 ? 'h2' : 'h3';

  const toggle = () => {
    setInner(!open);
    onOpenChange?.(!open);
  };

  return (
    <div className="collapsible">
      <Heading id={headingId} className="collapsible__heading">
        <button
          type="button"
          className="collapsible__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
        >
          <svg className="collapsible__chevron" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          <span>{title}</span>
        </button>
      </Heading>
      <div id={bodyId} hidden={!open}>
        {(open || keepMounted) && children}
      </div>
    </div>
  );
}
