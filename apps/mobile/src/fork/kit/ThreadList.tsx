import type { ComponentProps } from "react";
import { HomeScreen } from "../../features/home/HomeScreen";

/** Upstream's list of every thread: searching, choosing several, and its first-run screens. */
export function ThreadList(props: ComponentProps<typeof HomeScreen>) {
  return <HomeScreen {...props} />;
}
