import type { ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../components/ui/popover";

/** A quiet button that opens a list above itself. */
export function PopoverButton(props: {
  readonly label: string;
  /** What a screen reader calls the list. */
  readonly title: string;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost-muted" size="micro" className={props.className} />}
      >
        {props.label}
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" padding="compact" aria-label={props.title}>
        {props.children}
      </PopoverPopup>
    </Popover>
  );
}
