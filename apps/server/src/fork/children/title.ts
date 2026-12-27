/** Codex names a child by its path, such as `/root/launch_review`. People read "Launch review". */
export function childTitle(path: string): string {
  const name = path.split("/").findLast(Boolean)?.replace(/[_-]+/g, " ").trim();
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : path;
}
