// The black and white accent stays off what is drawn on somebody else's picture or page: ink is
// lost on a dark one, paper on a white one.
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import "~/index.css";
import { render } from "../../../test/render";
import { readPreviewAnnotationTheme } from "../../browser/annotationTheme";
import { ImageAnnotationOverlay } from "../../components/chat/ImageAnnotationOverlay";
import { ZoomableImageNaturalSize } from "../../components/chat/ZoomableImage";
import {
  isDefaultThreadDetailsVisibility,
  RESET_THREAD_DETAILS_ITEMS,
  resolveThreadDetailsVisibility,
} from "../../components/chat/threadDetailsItems";

const MIN_SPREAD = 60;

/** How far a colour is from grey: the widest gap between its red, green and blue. */
function spread(color: string): number {
  const context = new OffscreenCanvas(1, 1).getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return Math.max(red!, green!, blue!) - Math.min(red!, green!, blue!);
}

/** Shows the page in one theme until the test ends. */
function look(theme: "light" | "dark") {
  const { classList } = document.documentElement;
  classList.toggle("dark", theme === "dark");
  return { [Symbol.dispose]: () => classList.remove("dark") };
}

it.each(["light", "dark"] as const)("the pen for pictures has a colour, %s", async (theme) => {
  using _look = look(theme);
  await using _screen = await render(
    <ZoomableImageNaturalSize value={{ width: 200, height: 100 }}>
      <ImageAnnotationOverlay
        target={{ src: "", name: "shot.png" } as never}
        onStatusChange={() => {}}
        onSaved={() => {}}
        onExit={() => {}}
      />
    </ZoomableImageNaturalSize>,
  );
  const pen = page.getByRole("radio", { name: "Theme color" }).element();
  const painted = [pen, ...pen.querySelectorAll("*")].map((element) =>
    spread(getComputedStyle(element).backgroundColor),
  );
  expect(Math.max(...painted)).toBeGreaterThan(MIN_SPREAD);
});

it.each(["light", "dark"] as const)("the frame around a page's element too, %s", (theme) => {
  using _look = look(theme);
  const { primary, ring } = readPreviewAnnotationTheme();
  expect(spread(primary)).toBeGreaterThan(MIN_SPREAD);
  expect(spread(ring)).toBeGreaterThan(MIN_SPREAD);
});

it("a thread's panel starts as Restore defaults leaves it, with usage and context", () => {
  const fresh = resolveThreadDetailsVisibility(DEFAULT_UNIFIED_SETTINGS);
  expect(isDefaultThreadDetailsVisibility(fresh)).toBe(true);
  expect(resolveThreadDetailsVisibility(RESET_THREAD_DETAILS_ITEMS)).toEqual(fresh);
  expect(fresh).toMatchObject({ usage: true, context: true });
});
