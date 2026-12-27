import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { threadLinkContextReferences } from "@t3tools/shared/composerContextReferences";
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { promptLinkAppPath } from "@t3tools/shared/promptLinks";
import { describe, expect, it } from "vite-plus/test";

const thread = {
  environmentId: EnvironmentId.make("mac.1"),
  threadId: ThreadId.make("thread:delegated/task%3A1"),
};
const pasted = (text: string) =>
  threadLinkContextReferences(text, [], () => "A thread").records.map(
    ({ environmentId, threadId }) => ({ environmentId, threadId }),
  );

describe("a copied link to a thread", () => {
  // As the menus call it: with the address of the hosted app, which nobody has.
  const link = threadChipCopyTarget(thread, "A thread", DEFAULT_HOSTED_APP_URL).value;

  it("opens the app, on the Mac and on the phone", () => {
    expect(link).toMatch(/^helmline:\/\/threads\//);
    const [, environmentId, threadId] = promptLinkAppPath(link)!.split("/");
    expect([environmentId, threadId].map((id) => decodeURIComponent(id!))).toEqual([
      thread.environmentId,
      thread.threadId,
    ]);
  });

  it("becomes the thread again in a message, alone or in a sentence", () => {
    for (const text of [link, `See ${link}, please.`, `[A thread](${link})`, `<${link}>`])
      expect(pasted(text)).toEqual([thread]);
  });

  it("is still read as it was copied before", () => {
    const { environmentId, threadId } = thread;
    const path = [environmentId, threadId].map(encodeURIComponent).join("/");
    expect(pasted(`${DEFAULT_HOSTED_APP_URL}/threads/${path}`)).toEqual([thread]);
  });
});
