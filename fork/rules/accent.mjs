// Upstream draws buttons, switches and selected tabs in blue. Ours are black on white and white on
// black, so that a colour always says something about the work.
import { anchored } from "./identity-edits.mjs";

const PALETTES = "packages/shared/src/themePalettes.ts";
const PAGES = "apps/desktop/src/window/frontend.css";
const CSS = "apps/web/src/index.css";

const INK = "#18181b";
const PAPER = "#f5f5f5";
const WEB_INK = "oklch(0.21 0.006 285.885)";
const WEB_PAPER = "oklch(0.97 0 0)";

const WEB_FILES = [
  CSS,
  PAGES,
  "apps/web/src/browser/annotationTheme.ts",
  "apps/desktop/src/preview/Manager.ts",
  "apps/desktop/src/preview/Annotation.css",
  "apps/desktop/src/preview/AnnotationStyles.generated.ts",
];

export const edits = [
  anchored(
    "accent-dark-text",
    PALETTES,
    `accent: "#346bf1",\n  accentForeground: "#ffffff"`,
    `accent: "${PAPER}",\n  accentForeground: "${INK}"`,
  ),
  anchored(
    "accent-dark-send",
    PALETTES,
    `messageAction: "#346bf1",\n  messageActionForeground: "#ffffff",\n  messageActionHover: "#3061d9"`,
    `messageAction: "${PAPER}",\n  messageActionForeground: "${INK}",\n  messageActionHover: "#d4d4d4"`,
  ),
  anchored(
    "accent-light-send",
    PALETTES,
    `messageActionHover: "#3160db"`,
    `messageActionHover: "#3f3f46"`,
  ),
  anchored("accent-light-update", PALETTES, `updateSurface: "#e0e6f7"`, `updateSurface: "#f4f4f5"`),
  anchored(
    "accent-dark-update",
    PALETTES,
    `updateForeground: "#51a2ff",\n  updateSurface: "#121b34"`,
    `updateForeground: "${PAPER}",\n  updateSurface: "#1e1e1e"`,
  ),
  anchored(
    "accent-dark-web",
    CSS,
    "--primary: oklch(0.571 0.21 264);",
    `--primary: ${WEB_PAPER};\n    --primary-foreground: var(--color-zinc-900);`,
  ),
  anchored(
    "accent-dark-web-update",
    CSS,
    "--update-foreground: var(--color-blue-400);",
    "--update-foreground: var(--foreground);",
  ),
  // Upstream's second button is the colour of the card it lies on, so only its words show.
  anchored(
    "accent-light-second-button",
    PALETTES,
    `secondary: "#fafafa",\n  secondaryForeground: "#27272a"`,
    `secondary: "#ebebee",\n  secondaryForeground: "#27272a"`,
  ),
  anchored(
    "accent-dark-second-button",
    PALETTES,
    `secondary: "#111111",\n  secondaryForeground: "#f5f5f5"`,
    `secondary: "#2a2a2a",\n  secondaryForeground: "#f5f5f5"`,
  ),
  // A white knob on a white track would hide which way the switch is.
  anchored(
    "accent-phone-switch",
    "apps/mobile/src/components/ui/ThemedSwitch.tsx",
    '      trackColorOnClassName="accent-switch-active-track"\n',
    '      trackColorOnClassName="accent-switch-active-track"\n      thumbColorClassName={props.value ? "accent-switch-active-thumb" : undefined}\n',
  ),
  anchored(
    "accent-pages-text",
    PAGES,
    ".primary {\n  background: var(--accent);\n  color: white;",
    ".primary {\n  background: var(--accent);\n  color: light-dark(white, #18181b);",
  ),
];

export const literals = [
  {
    id: "accent-palette-light",
    files: [PALETTES],
    find: /#1b4ed8/g,
    to: INK,
    min: 5,
  },
  {
    id: "accent-palette-dark",
    files: [PALETTES],
    find: /#346bf1/g,
    to: PAPER,
    min: 2,
  },
  {
    id: "accent-web-light",
    files: WEB_FILES,
    find: /oklch\(0\.488 0\.217 264\)/g,
    to: WEB_INK,
    min: 8,
  },
  {
    id: "accent-web-dark",
    files: WEB_FILES,
    find: /oklch\(0\.571 0\.21 264\)/g,
    to: WEB_PAPER,
    min: 1,
  },
];
