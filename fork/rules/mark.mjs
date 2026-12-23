// Our mark: an H whose crossbar is a course line. It fills exactly the box upstream's mark did
// (viewBox `15.5309 37 94.3941 56.96`), so one text rule swaps it everywhere it is drawn.
const BARS = [
  "M15.53 44A7 7 0 0 1 29.53 44V86.96A7 7 0 0 1 15.53 86.96Z",
  "M95.92 44A7 7 0 0 1 109.92 44V86.96A7 7 0 0 1 95.92 86.96Z",
];
const COURSE = "M22.53 68C52.77 68 72.68 50 102.92 50V63C72.68 63 52.77 81 22.53 81Z";

export const MARK = [...BARS, COURSE].join("");
