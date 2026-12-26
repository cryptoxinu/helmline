import { describe, expect, it } from "@effect/vitest";

import { parseAppLink } from "./appLinks.ts";
import { notificationLinkFromBody } from "./notificationLinks.ts";

describe("parseAppLink", () => {
  it("maps apps/mobile paths across helmline-nitro, helmline, and https://app.helmline.invalid", () => {
    expect(parseAppLink("helmline-nitro://threads/env%201/thread-1")).toEqual({
      kind: "thread",
      environmentId: "env 1",
      threadId: "thread-1",
    });
    expect(parseAppLink("helmline://threads/env-1/thread-2")).toEqual({
      kind: "thread",
      environmentId: "env-1",
      threadId: "thread-2",
    });
    expect(parseAppLink("helmline-dev://threads/env-1/thread-2")).toEqual({
      kind: "thread",
      environmentId: "env-1",
      threadId: "thread-2",
    });
    expect(parseAppLink("helmline-preview://threads/env-1/thread-2")).toEqual({
      kind: "thread",
      environmentId: "env-1",
      threadId: "thread-2",
    });
    expect(parseAppLink("https://app.helmline.invalid/threads/env-1/thread-2")).toEqual({
      kind: "thread",
      environmentId: "env-1",
      threadId: "thread-2",
    });
    expect(
      parseAppLink("helmline-nitro-dev://pull-requests/env/proj/acme%2Fapp/42?host=github.com"),
    ).toEqual({
      kind: "pull-request",
      environmentId: "env",
      projectId: "proj",
      repository: "acme/app",
      number: 42,
      host: "github.com",
    });
    expect(parseAppLink("helmline-nitro://settings/environments/env")).toEqual({
      kind: "settings",
      screen: { name: "Environment", environmentId: "env" },
    });
    expect(parseAppLink("helmline-nitro://workflows")).toEqual({ kind: "workflows" });
    expect(parseAppLink("helmline-nitro://workflows/env/run")).toEqual({
      kind: "workflow-run",
      environmentId: "env",
      runId: "run",
    });
    expect(parseAppLink("helmline-nitro://threads/env/thread/device")).toEqual({
      kind: "thread-device",
      environmentId: "env",
      threadId: "thread",
    });
    expect(parseAppLink("helmline-nitro://settings/thread-rows")).toEqual({
      kind: "settings",
      screen: { name: "ThreadRows" },
    });
    expect(parseAppLink("helmline-nitro://settings/navigation")).toEqual({
      kind: "settings",
      screen: { name: "NavigationTabs" },
    });
    expect(parseAppLink("helmline://settings/navigation-tabs")).toEqual({
      kind: "settings",
      screen: { name: "NavigationTabs" },
    });
    expect(parseAppLink("helmline://settings/organization")).toEqual({
      kind: "settings",
      screen: { name: "General" },
    });
    expect(parseAppLink("helmline-nitro://settings/diagnostics")).toEqual({
      kind: "settings",
      screen: { name: "Diagnostics" },
    });
  });

  it("parses workflow runs and all thread sub-routes", () => {
    expect(parseAppLink("https://app.helmline.invalid/workflows/env-1/run-9")).toEqual({
      kind: "workflow-run",
      environmentId: "env-1",
      runId: "run-9",
    });
    expect(parseAppLink("helmline-nitro://threads/env-1/thread-1/files")).toEqual({
      kind: "thread-files",
      environmentId: "env-1",
      threadId: "thread-1",
    });
    expect(parseAppLink("helmline://threads/env-1/thread-1/files/src/app%20main.ts")).toEqual({
      kind: "thread-file",
      environmentId: "env-1",
      threadId: "thread-1",
      path: "src/app main.ts",
    });
    expect(
      parseAppLink("https://app.helmline.invalid/threads/env-1/thread-1/browser?tabId=tab-2"),
    ).toEqual({
      kind: "thread-browser",
      environmentId: "env-1",
      threadId: "thread-1",
      tabId: "tab-2",
    });
    expect(parseAppLink("helmline-nitro://threads/env-1/thread-1/git")).toEqual({
      kind: "thread-git",
      environmentId: "env-1",
      threadId: "thread-1",
    });
    expect(parseAppLink("helmline-nitro://threads/env-1/thread-1/git/commit")).toEqual({
      kind: "thread-git-commit",
      environmentId: "env-1",
      threadId: "thread-1",
    });
    expect(parseAppLink("helmline-nitro://threads/env-1/thread-1/git/branches")).toEqual({
      kind: "thread-git-branches",
      environmentId: "env-1",
      threadId: "thread-1",
    });
    expect(
      parseAppLink(
        "helmline://threads/env-1/thread-1/apps/item-7?conversationThreadId=child-1&revision=r2&title=Linear",
      ),
    ).toEqual({
      kind: "thread-mcp-app",
      environmentId: "env-1",
      threadId: "thread-1",
      itemId: "item-7",
      conversationThreadId: "child-1",
      revision: "r2",
      title: "Linear",
    });
    expect(parseAppLink("helmline://threads/env-1/thread-1/devices")).toEqual({
      kind: "thread-device",
      environmentId: "env-1",
      threadId: "thread-1",
    });
  });

  it("parses settings routes including diagnostics, scheduled-tasks/new, and direct language", () => {
    expect(parseAppLink("helmline-nitro://settings/language")).toEqual({
      kind: "settings",
      screen: { name: "Language" },
    });
    expect(parseAppLink("https://app.helmline.invalid/settings/diagnostics")).toEqual({
      kind: "settings",
      screen: { name: "Diagnostics" },
    });
    expect(parseAppLink("helmline://settings/scheduled-tasks/new")).toEqual({
      kind: "settings",
      screen: { name: "ScheduledTaskNew" },
    });
    expect(parseAppLink("helmline://settings/scheduled-tasks/new?environmentId=env-2")).toEqual({
      kind: "settings",
      screen: { name: "ScheduledTaskNew", environmentId: "env-2" },
    });
  });

  it("extracts prompt-prefill query params for /new and /threads/:env/:id", () => {
    expect(
      parseAppLink(
        "https://app.helmline.invalid/new?prompt=Fix+the+bug&repo=cryptoxinu/helmline&provider=codex&model=gpt-5",
      ),
    ).toEqual({
      kind: "new-chat",
      promptSearch: "prompt=Fix+the+bug&repo=cryptoxinu%2Fhelmline&provider=codex&model=gpt-5",
    });
    expect(parseAppLink("helmline://threads/env-1/thread-1?prompt=Follow+up")).toEqual({
      kind: "thread",
      environmentId: "env-1",
      threadId: "thread-1",
      promptSearch: "prompt=Follow+up",
    });
  });

  it("fills Add Environment from a pairing link without connecting", () => {
    const pairingUrl = "https://box.example/#token=abc";
    expect(
      parseAppLink(
        `helmline-nitro://connections/new?pairingUrl=${encodeURIComponent(pairingUrl)}&autoConnect=1`,
      ),
    ).toEqual({ kind: "settings", screen: { name: "AddEnvironment", pairingUrl } });
  });

  it("ignores parameters in a URL fragment", () => {
    expect(parseAppLink("https://app.helmline.invalid/new#prompt=foo")).toEqual({
      kind: "new-chat",
    });
    expect(
      parseAppLink("helmline-nitro://connections/new#pairingUrl=https://evil.example/pair"),
    ).toEqual({
      kind: "settings",
      screen: { name: "AddEnvironment" },
    });
    expect(
      parseAppLink("helmline-nitro://pull-requests/env/proj/acme%2Fapp/42#host=evil.com"),
    ).toEqual({
      kind: "pull-request",
      environmentId: "env",
      projectId: "proj",
      repository: "acme/app",
      number: 42,
    });
  });

  it("ignores unknown hosts, launcher URLs, and invalid paths", () => {
    expect(parseAppLink("https://example.com/threads/env/thread")).toBeNull();
    expect(
      parseAppLink("helmline://expo-development-client/?url=http://localhost:8081"),
    ).toBeNull();
    expect(parseAppLink("helmline-nitro://unknown/env/run")).toBeNull();
    expect(parseAppLink("helmline-nitro://workflows/env")).toBeNull();
    expect(parseAppLink("helmline-nitro://pull-requests/env/proj/repo/abc")).toBeNull();
    expect(parseAppLink("helmline://settings/constructor")).toBeNull();
    expect(parseAppLink("helmline://settings/voice/advanced/extra")).toBeNull();
    expect(parseAppLink("helmline://settings/voice/other")).toBeNull();
    expect(parseAppLink("helmline://new/other")).toBeNull();
    expect(parseAppLink("helmline://new/project/extra")).toBeNull();
  });

  it("maps classic thread-preferences, voice/advanced, and new/project links", () => {
    expect(parseAppLink("helmline://settings/thread-preferences")).toEqual({
      kind: "settings",
      screen: { name: "ServerSettings", page: "threads" },
    });
    expect(parseAppLink("https://app.helmline.invalid/settings/voice/advanced")).toEqual({
      kind: "settings",
      screen: { name: "VoiceAdvanced" },
    });
    expect(parseAppLink("helmline://new/project")).toEqual({ kind: "new-chat" });
    expect(parseAppLink("https://app.helmline.invalid/new/project?prompt=Start+app")).toEqual({
      kind: "new-chat",
      promptSearch: "prompt=Start+app",
    });
  });
});

describe("notificationLinkFromBody", () => {
  it("opens the relay's thread deep link, falling back to its ids", () => {
    expect(notificationLinkFromBody('{"deepLink":"/threads/e/t"}')).toEqual({
      kind: "thread",
      environmentId: "e",
      threadId: "t",
    });
    expect(
      notificationLinkFromBody('{"deepLink":"/settings","environmentId":"e","threadId":"t"}'),
    ).toEqual({ kind: "thread", environmentId: "e", threadId: "t" });
  });
});
