import React, { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export interface AccordionTriggerProps {
  isOpen: boolean;
  onToggle: () => void;
  /** Left-aligned content (icon + title). */
  children: ReactNode;
  /** Right-aligned content (status badges). */
  right?: ReactNode;
  testId?: string;
  className?: string;
}

/**
 * Compact accordion trigger used inside floating draggable panels.
 * Renders a full-width toggle button with an accessible expanded state
 * and a rotating chevron. Dragging is not initiated because this element
 * is not a `.drag-handle` (see `useDraggableWindow`).
 */
export const AccordionTrigger: React.FC<AccordionTriggerProps> = ({
  isOpen,
  onToggle,
  children,
  right,
  testId,
  className = "",
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={isOpen}
    data-testid={testId}
    className={`flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-800/40 ${className}`}
  >
    <span className="flex min-w-0 items-center gap-2">{children}</span>
    <span className="flex shrink-0 items-center gap-2">
      {right}
      <ChevronDown
        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
          isOpen ? "rotate-180" : ""
        }`}
      />
    </span>
  </button>
);

export interface CollapsibleBodyProps {
  isOpen: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Collapsible wrapper that keeps children mounted (so queries/test-ids
 * remain resolvable) while animating between a collapsed (0 height) and
 * expanded state via a max-height transition.
 */
export const CollapsibleBody: React.FC<CollapsibleBodyProps> = ({
  isOpen,
  children,
  className = "",
}) => (
  <div
    className={`overflow-hidden transition-all duration-300 ease-in-out ${
      isOpen ? "max-h-[2400px] opacity-100" : "max-h-0 opacity-0"
    } ${className}`}
  >
    {children}
  </div>
);
