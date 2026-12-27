// What a thread says while a turn that was cut off waits to go on. The same words on the Mac and the phone.
import { clockTime } from "./threads.ts";

/** Where the switch is, which T3 describes for updates and crashes only. */
export const lostConnectionNote = (switchName: string) => ({
  title: "After a lost connection",
  detail: `A turn that was cut off goes on by itself. “${switchName}” turns this off.`,
});

export const waitWords = (at: number, now: number) => ({
  title: "This turn was cut off",
  detail: `It goes on by itself at ${clockTime(at, now)}`,
  action: "Stop",
});
