// What a thread says while a turn that was cut off waits to go on. The same words on the Mac and the phone.
import { clockTime } from "./threads.ts";

export const waitWords = (at: number, now: number) => ({
  title: "This turn was cut off",
  detail: `It goes on by itself at ${clockTime(at, now)}`,
  action: "Stop",
});
