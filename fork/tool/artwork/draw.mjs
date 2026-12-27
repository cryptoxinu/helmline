#!/usr/bin/env node
// `node fork/tool/artwork/draw.mjs <checkout with node_modules>`: draws fork/rules/files/ again.
// It borrows `sharp` from an installed checkout of the app, which already depends on it.
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COLORS,
  THEMES,
  diskImage,
  emptyLayer,
  flat,
  icon,
  markLayer,
  markOnly,
  paperLayer,
  welcome,
} from "./scenes.mjs";

const FORK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(FORK, "rules/files");
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const SCENE_DENSITY = 72;
const CHANNELS = [
  ["prod", "black", "t3-black"],
  ["nightly", "nightly", "nightly"],
  ["dev", "blueprint", "blueprint"],
];
const ROUNDED = { radius: 0.225 };
// The classic macOS safe area: an 824-pixel body in a 1024-pixel canvas.
const MAC = { inset: 100 / 1024, radius: 0.225 };

/** An .ico file that holds PNGs: a directory, then the pictures. */
export function ico(pictures) {
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size % 256, at);
    header.writeUInt8(size % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pictures.map(({ png }) => png)]);
}

function write(file, data) {
  const target = path.join(OUT, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
}

const loadSharp = (checkout) =>
  createRequire(path.join(path.resolve(checkout), "scripts/package.json"))("sharp");

function drawer(sharp) {
  const render = (scene) => sharp(Buffer.from(scene), { density: SCENE_DENSITY });
  const png = (scene) => render(scene).png({ compressionLevel: 9, palette: false }).toBuffer();
  const opaque = (scene) => render(scene).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
  const jpeg = (scene) => render(scene).jpeg({ quality: 88 }).toBuffer();
  return { png, opaque, jpeg };
}

async function drawIcons({ png, opaque }) {
  for (const [channel, plain, web] of CHANNELS) {
    const colors = COLORS[channel];
    const folder = `assets/${channel}`;
    const rounded = (size) => png(icon(colors, size, ROUNDED));
    const favicon = ico(
      await Promise.all(ICO_SIZES.map(async (size) => ({ size, png: await rounded(size) }))),
    );
    write(`${folder}/${plain}-ios-1024.png`, await opaque(icon(colors, 1024)));
    write(`${folder}/${plain}-macos-1024.png`, await png(icon(colors, 1024, MAC)));
    write(`${folder}/${plain}-universal-1024.png`, await rounded(1024));
    // The page shows this one while the app starts, so it has the rounded corners of the others.
    write(`${folder}/${web}-web-apple-touch-180.png`, await rounded(180));
    for (const size of [16, 32]) {
      write(`${folder}/${web}-web-favicon-${size}x${size}.png`, await rounded(size));
    }
    for (const size of [192, 512]) {
      write(`${folder}/${web}-web-icon-${size}x${size}.png`, await rounded(size));
    }
    write(`${folder}/${web}-web-favicon.ico`, favicon);
    write(`${folder}/${web}-windows.ico`, favicon);
    write(`${folder}/app-icon.icon/Assets/text.svg`, markLayer(colors.ink));
    if (channel !== "prod") {
      write(`${folder}/app-icon.icon/Assets/background.svg`, paperLayer(colors.paper));
    }
  }
  write("empty.svg", emptyLayer());
}

async function drawPhone({ png, opaque, jpeg }) {
  const assets = "apps/mobile/assets";
  for (const channel of ["dev", "nightly"]) {
    const name = `${assets}/android-icon-background-${channel}.png`;
    write(name, await opaque(flat(COLORS[channel].paper, 432)));
  }
  const white = await png(markOnly(432, 0.48, "#FFFFFF"));
  write(`${assets}/android-icon-foreground.png`, white);
  write(`${assets}/android-notification-icon.png`, await png(markOnly(96, 0.92, "#FFFFFF")));
  write(`${assets}/welcome.jpg`, await jpeg(welcome.still(THEMES.dark, { orbits: true })));
  for (const [theme, folder] of [
    ["dark", "welcome-motion"],
    ["light", "welcome-motion/light"],
  ]) {
    write(`${assets}/splash/welcome-${theme}.png`, await opaque(welcome.still(THEMES[theme])));
    write(`${assets}/${folder}/horizon.jpg`, await jpeg(welcome.horizon(THEMES[theme])));
    for (const layer of ["light", "mark", "orbits", "spark", "trail"]) {
      write(`${assets}/${folder}/${layer}.png`, await png(welcome[layer](THEMES[theme])));
    }
  }
}

function drawDiskImages(name) {
  const latest = { page: "#ECECEE", ink: "#2B2B30", quiet: "#5C5C63" };
  const nightly = { page: "#24272D", ink: "#FFFFFF", quiet: "#B4B7BD" };
  write("apps/desktop/resources/dmg/dmg-background-latest.svg", diskImage(latest, name));
  write("apps/desktop/resources/dmg/dmg-background-nightly.svg", diskImage(nightly, name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const checkout = process.argv[2];
  if (!checkout) throw new Error("usage: draw.mjs <checkout of the app with node_modules>");
  const draw = drawer(loadSharp(checkout));
  const { name } = JSON.parse(fs.readFileSync(path.join(FORK, "identity.json"), "utf8"));
  await drawIcons(draw);
  await drawPhone(draw);
  drawDiskImages(name);
}
