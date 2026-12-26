// What a thread is called outside this Mac. Until its agent names it, and also when that failed, a
// thread is called after the person's message, and messages stay here.
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import * as Effect from "effect/Effect";
import type { AgentAwarenessThread } from "../../../orchestration-v2/ProjectionStore.ts";
import type { ThreadManagementService } from "../../../orchestration-v2/ThreadManagementService.ts";

const UNNAMED = "New thread";
const CUT_OFF = /(?:\.\.\.|…)$/u;

const plain = (text: string) => text.trim().replace(/\s+/gu, " ").normalize("NFC").toLowerCase();

/** The app makes such a title from the words of a message, without what is behind its links. */
export function isFromMessage(title: string, message: string): boolean {
  const words = replaceComposerContextReferences(message, ({ kind, label }) =>
    kind === "image" ? "" : label,
  );
  const start = plain(title.replace(CUT_OFF, ""));
  return [message, composerFileLinksToPlainText(words)].some((text) =>
    plain(text).startsWith(start),
  );
}

/** @returns gives a thread the title that may leave this Mac; it reads the messages once a title */
export function makeNamed(threads: Pick<ThreadManagementService["Service"], "getThreadRecords">) {
  const known = new Map<ThreadId, { readonly title: string; readonly name: string }>();
  const lookUp = Effect.fnUntraced(function* ({ id, title }: AgentAwarenessThread) {
    const { thread, messages } = yield* threads.getThreadRecords(id, ["messages"], {
      messageRoles: ["user"],
    });
    const isOwn =
      thread.titleRenamed === true || !messages.some(({ text }) => isFromMessage(title, text));
    const name = isOwn ? title : UNNAMED;
    known.set(id, { title, name });
    return name;
  });
  return Effect.fnUntraced(function* (thread: AgentAwarenessThread) {
    if (thread.titleRegeneration != null) return { ...thread, title: UNNAMED };
    const last = known.get(thread.id);
    const name =
      last?.title === thread.title
        ? last.name
        : yield* lookUp(thread).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("a thread's name could not be checked", { cause }).pipe(
                Effect.as(UNNAMED),
              ),
            ),
          );
    return { ...thread, title: name };
  });
}
