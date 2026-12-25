// For reading a text and choosing from it.
import type { ReactNode } from "react";

import { CheckboxMark } from "../../components/ui/checkbox";
import { cn } from "../../lib/utils";

export { default as Markdown } from "../../components/ChatMarkdown";
export { Badge } from "../../components/ui/badge";

export function CheckRow(props: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly children: ReactNode;
}) {
  const { checked, onChange, children } = props;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-accent"
    >
      <span className="flex h-5 items-center">
        <CheckboxMark checked={checked} />
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}

const LOOK = {
  same: "border-transparent",
  added: "border-success bg-success/8",
  removed: "border-destructive bg-destructive/6 text-muted-foreground line-through",
} as const;
const SPOKEN = { same: null, added: "Added: ", removed: "Removed: " } as const;

/** One line of a text that changed, marked at its edge and for a screen reader. */
export function ChangedLine(props: {
  readonly kind: keyof typeof LOOK;
  readonly text: string;
  readonly isHeading: boolean;
}) {
  const { kind, text, isHeading } = props;
  return (
    <p
      className={cn(
        "min-h-5 whitespace-pre-wrap break-words border-s-2 px-3 py-0.5 text-sm",
        isHeading && "font-semibold",
        LOOK[kind],
      )}
    >
      {SPOKEN[kind] === null ? null : <span className="sr-only">{SPOKEN[kind]}</span>}
      {text}
    </p>
  );
}
