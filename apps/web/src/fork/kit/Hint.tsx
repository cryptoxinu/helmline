import type { ReactElement } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../components/ui/tooltip";

/** One line of detail that shows on hover, beside the element it explains. */
export function Hint({
  text,
  side = "right",
  children,
}: {
  readonly text: string;
  readonly side?: "right" | "top";
  readonly children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side}>{text}</TooltipPopup>
    </Tooltip>
  );
}
