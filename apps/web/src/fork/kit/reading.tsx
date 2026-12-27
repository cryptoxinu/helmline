// For reading a text.
import { cn } from "../../lib/utils";

export { default as Markdown } from "../../components/ChatMarkdown";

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
