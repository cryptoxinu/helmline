// Every picture we ship in place of upstream's, as SVG. Black, white and greys only.
import { MARK } from "../../rules/mark.mjs";

export const COLORS = {
  prod: { paper: ["#1A1A1D", "#050506"], ink: "#FFFFFF" },
  nightly: { paper: ["#3A3F48", "#1D2026"], ink: "#FFFFFF" },
  dev: { paper: ["#FFFFFF", "#E4E4E8"], ink: "#111113" },
};

const svg = (width, height, inner, viewBox = `0 0 ${width} ${height}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">${inner}</svg>\n`;

const gradient = (id, [top, bottom]) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>`;

/** The mark in its own 128-unit square, as Icon Composer's layers expect it. */
export const markLayer = (ink) => svg(128, 128, `<path d="${MARK}" fill="${ink}"/>`);

/** `rx="10"` is what upstream's Android export looks for to remove the corners. */
export const paperLayer = (paper) =>
  svg(
    128,
    128,
    `${gradient("paper", paper)}<rect width="128" height="128" rx="10" fill="url(#paper)"/>`,
  );

export const emptyLayer = () => svg(128, 128, "");

function markAt(size, fraction, ink) {
  const scale = (size * fraction) / 94.3941;
  const x = size / 2 - 62.728 * scale;
  const y = size / 2 - 65.48 * scale;
  return `<path transform="translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${scale.toFixed(4)})" d="${MARK}" fill="${ink}"/>`;
}

/** An app icon: `inset` and `radius` are fractions of its size. */
export function icon({ paper, ink }, size, { inset = 0, radius = 0 } = {}) {
  const side = size * (1 - 2 * inset);
  const body = `<rect x="${size * inset}" y="${size * inset}" width="${side}" height="${side}" rx="${side * radius}" fill="url(#paper)"/>`;
  return svg(
    size,
    size,
    gradient("paper", paper) + body + markAt(size, 0.62 * (1 - 2 * inset), ink),
  );
}

export const flat = (paper, size) =>
  svg(
    size,
    size,
    `${gradient("paper", paper)}<rect width="${size}" height="${size}" fill="url(#paper)"/>`,
  );

export const markOnly = (size, fraction, ink) => svg(size, size, markAt(size, fraction, ink));

// The welcome picture is 640 by 380 units; the layers match `welcomeMotion.ts`.
const HORIZON = { x: 320, y: 826, r: 598 };
const ORBITS = [
  [322, 155, 185, 44, -18],
  [312, 159, 215, 68, 14],
  [322, 156, 254, 66, -13],
];
const STARS = [
  [92, 60],
  [150, 112],
  [208, 38],
  [262, 74],
  [404, 46],
  [452, 98],
  [520, 52],
  [566, 120],
  [60, 140],
  [596, 84],
];

const glow = (id, ink, opacity) =>
  `<radialGradient id="${id}"><stop stop-color="${ink}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient>`;

function horizonArt({ page, ink, strength }) {
  const { x, y, r } = HORIZON;
  const stars = STARS.map(
    ([sx, sy]) => `<circle cx="${sx}" cy="${sy}" r=".9" fill="${ink}" opacity=".35"/>`,
  );
  return [
    `<defs>${glow("halo", ink, strength)}<linearGradient id="edge" x1="0" x2="1"><stop stop-color="${ink}" stop-opacity="0"/><stop offset=".5" stop-color="${ink}"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient></defs>`,
    `<rect width="640" height="380" fill="${page}"/>`,
    ...stars,
    `<ellipse cx="320" cy="236" rx="300" ry="96" fill="url(#halo)"/>`,
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${page}"/>`,
    `<path d="M20 ${(y - Math.sqrt(r ** 2 - 300 ** 2)).toFixed(2)}A${r} ${r} 0 0 1 620 ${(y - Math.sqrt(r ** 2 - 300 ** 2)).toFixed(2)}" fill="none" stroke="url(#edge)" stroke-width="1.6"/>`,
  ].join("");
}

const orbitArt = (ink) =>
  ORBITS.map(
    ([cx, cy, rx, ry, tilt]) =>
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${tilt} ${cx} ${cy})" fill="none" stroke="${ink}" stroke-width=".8" opacity=".22"/>`,
  ).join("");

const markInWelcome = (ink) =>
  `<svg x="260" y="99.8" width="120" height="72.4" viewBox="15.5309 37 94.3941 56.96"><path d="${MARK}" fill="${ink}"/></svg>`;

export const THEMES = {
  dark: { page: "#000000", ink: "#FFFFFF", strength: 0.3 },
  light: { page: "#FFFFFF", ink: "#111113", strength: 0.12 },
};

export const welcome = {
  horizon: (theme) => svg(1920, 1140, horizonArt(theme), "0 0 640 380"),
  still: (theme, { orbits = false } = {}) =>
    svg(
      1920,
      1140,
      horizonArt(theme) + (orbits ? orbitArt(theme.ink) : "") + markInWelcome(theme.ink),
      "0 0 640 380",
    ),
  orbits: ({ ink }) => svg(1920, 810, orbitArt(ink), "0 0 640 270"),
  mark: ({ ink }) =>
    svg(
      420,
      324,
      `<svg x="10" y="17.8" width="120" height="72.4" viewBox="15.5309 37 94.3941 56.96"><path d="${MARK}" fill="${ink}"/></svg>`,
      "0 0 140 108",
    ),
  light: ({ ink }) =>
    svg(
      192,
      192,
      `<defs>${glow("halo", ink, 0.35)}</defs><circle cx="32" cy="32" r="16" fill="url(#halo)"/><circle cx="32" cy="32" r="4" fill="${ink}"/>`,
      "0 0 64 64",
    ),
  spark: ({ ink }) =>
    svg(
      384,
      132,
      `<defs>${glow("halo", ink, 0.4)}</defs><ellipse cx="64" cy="22" rx="40" ry="12" fill="url(#halo)"/><circle cx="64" cy="22" r="3.4" fill="${ink}"/>`,
      "0 0 128 44",
    ),
  trail: ({ ink }) =>
    svg(
      240,
      12,
      `<defs><linearGradient id="fade"><stop stop-color="${ink}" stop-opacity="0"/><stop offset="1" stop-color="${ink}"/></linearGradient></defs><path d="M0 2L80 .8V3.2Z" fill="url(#fade)"/>`,
      "0 0 80 4",
    ),
};

/** The window that opens with the disk image. */
export function diskImage({ page, ink, quiet }, name) {
  const text = (y, size, weight, fill, words) =>
    `<text x="320" y="${y}" fill="${fill}" font-family="Helvetica" font-size="${size}" font-weight="${weight}" text-anchor="middle">${words}</text>`;
  const inner = [
    `<rect width="640" height="432" fill="${page}"/>`,
    `<svg x="32" y="23" width="30" height="18" viewBox="15.5309 37 94.3941 56.96"><path d="${MARK}" fill="${ink}"/></svg>`,
    text(104, 23, 700, ink, `Drag ${name} into Applications.`),
    `<path d="M270 216H366M356 206L367 216L356 226" stroke="${quiet}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    text(367, 12, 400, quiet, "Once copied, open it from Applications."),
  ];
  return svg(1280, 864, inner.join(""), "0 0 640 432");
}
