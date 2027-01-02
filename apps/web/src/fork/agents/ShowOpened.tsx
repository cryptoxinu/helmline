// What a line at the end of the chat opens, such as "Details", goes below that line. The chat
// scrolls to it only while it follows the newest message, so otherwise it opened behind the
// message box.
import type { MouseEvent, ReactNode } from "react";

const GAP = 12;

export function ShowOpened(props: {
  /** How much of the chat's end the message box covers. */
  readonly covered: number;
  readonly children: ReactNode;
}) {
  const onClick = ({ target }: MouseEvent) => {
    const button = (target as Element).closest("[data-thread-now-line] button[aria-expanded]");
    const view = button?.ownerDocument.defaultView;
    if (button && view) view.requestAnimationFrame(() => void show(button, props.covered + GAP));
  };
  return <div onClick={onClick}>{props.children}</div>;
}

async function show(button: Element, covered: number): Promise<void> {
  const panel = button.ownerDocument.getElementById(button.getAttribute("aria-controls") ?? "");
  if (panel === null || button.getAttribute("aria-expanded") !== "true") return;
  // It has its height only once it has unfolded. Closing it meanwhile cancels that.
  await Promise.allSettled(panel.getAnimations().map(({ finished }) => finished));
  panel.style.scrollMarginBottom = `${covered}px`;
  panel.scrollIntoView({ block: "nearest" });
}
