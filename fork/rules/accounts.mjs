// The hooks of "Claude Auto", which stands for all accounts of a vendor; see `fork/autopilot`.
import { anchored } from "./identity-edits.mjs";

const RUNTIME = "apps/server/src/orchestration-v2/runtimeLayer.ts";
const SOCKET = "apps/server/src/ws.ts";
const CATALOG = "apps/server/src/provider/ClaudeModelCatalog.ts";

const SETTINGS = "packages/contracts/src/settings.ts";
const ENABLED = "export const resolveProjectProviderInstanceEnabled = (";

const HANDOFF = "packages/client-runtime/src/handoff.ts";
const HANDOFF_IMPORT =
  'import type { ServerProvider, ServerProviderModel } from "@t3tools/contracts/server";\n';

const LIMITS = "packages/shared/src/usageLimits.ts";
const LIMITS_IMPORT = "import {\n  type ServerSettings,\n  resolveProjectProviderInstanceEnabled,\n";

const SOCKET_IMPORT = 'import { requestUrl } from "./requestUrl.ts";\n';
const CATALOG_IMPORT = 'import { compareSemverVersions } from "@t3tools/shared/semver";\n';

const CLAUDE = "apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts";
const CLAUDE_TEST = "apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.test.ts";
const CLAUDE_TEST_IMPORT = 'import * as Queue from "effect/Queue";\n';

export const edits = [
  // A project can take another GitHub login while its agents work. Upstream lets a renewed login pass, but refuses every
  // message to a Claude thread with commands in the background when the login is another one; here that thread goes on
  // too, and its next process has the new login.
  anchored(
    "login-keeps-background-work",
    CLAUDE,
    "            ...mcpOverrides,\n            environmentKey: ProviderAdapter.runtimePolicyEnvironmentAccountKey(\n              turnInput.runtimePolicy,\n            ),\n          });",
    "            ...mcpOverrides,\n          });",
  ),
  anchored(
    "login-keeps-background-work-comment",
    CLAUDE,
    "// A changed folder list or a renewed token alone must not end",
    "// A changed folder list or login alone must not end",
  ),
  anchored(
    "login-keeps-background-work-test",
    CLAUDE_TEST,
    'yield* h.startTurn("Request 2", { runtimePolicy: { workspace: undefined } });',
    `const environment = { GH_TOKEN: Redacted.make("another login") };
        yield* h.startTurn("Request 2", { runtimePolicy: { workspace: undefined, environment } });`,
  ),
  anchored(
    "login-keeps-background-work-test-import",
    CLAUDE_TEST,
    CLAUDE_TEST_IMPORT,
    `${CLAUDE_TEST_IMPORT}import * as Redacted from "effect/Redacted";\n`,
  ),
  anchored(
    "login-keeps-background-work-guide",
    "docs/user/source-control.md",
    "Claude picks up a changed choice on its next turn; other agents",
    "Claude picks up a changed choice on its next turn, or once its background commands have finished; other agents",
  ),
  anchored(
    "auto-in-commands",
    RUNTIME,
    "const layerThreadManagementProvided = ThreadManagementService.layerWithLegacyImporter.pipe(",
    `const layerThreadManagementProvided = ForkServer.threadsWithAuto(
  ThreadManagementService.layerWithLegacyImporter,
).pipe(`,
  ),
  anchored(
    "auto-in-new-threads",
    RUNTIME,
    "const layerThreadLaunchProvided = ThreadLaunchService.layer.pipe(",
    "const layerThreadLaunchProvided = ForkServer.launchesWithAuto(ThreadLaunchService.layer).pipe(",
  ),
  anchored(
    "auto-in-arrivals",
    RUNTIME,
    "const layerThreadImportProvided = ThreadImportService.layer.pipe(",
    "const layerThreadImportProvided = ForkServer.importsWithAuto(ThreadImportService.layer).pipe(",
  ),
  anchored(
    "auto-in-list-import",
    SOCKET,
    SOCKET_IMPORT,
    `${SOCKET_IMPORT}import { withAuto } from "./fork/compose.ts";\n`,
  ),
  anchored(
    "auto-in-list",
    SOCKET,
    `      const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
      const providerInstances =`,
    `      const providerRegistry = withAuto(yield* ProviderRegistry.ProviderRegistry);
      const providerInstances =`,
  ),
  // The apps offer only accounts that are in the settings, and this one never is.
  anchored(
    "auto-name",
    SETTINGS,
    ENABLED,
    `/** Ends the id of the entry that stands for all accounts of a vendor. */
export const ANY_ACCOUNT = "_any_account";

${ENABLED}`,
  ),
  anchored(
    "auto-is-on",
    SETTINGS,
    "    : isUnconfiguredDefaultInstanceEnabled(instanceId);",
    "    : instanceId.endsWith(ANY_ACCOUNT) || isUnconfiguredDefaultInstanceEnabled(instanceId);",
  ),
  // A thread with this entry chosen stays on its account, so no "Context handoff pending" under it.
  anchored(
    "auto-is-no-move-import",
    HANDOFF,
    HANDOFF_IMPORT,
    `${HANDOFF_IMPORT}import { ANY_ACCOUNT } from "@t3tools/contracts/settings";\n`,
  ),
  anchored(
    "auto-is-no-move",
    HANDOFF,
    "    from.instanceId !== selection.instanceId &&\n",
    `    from.instanceId !== selection.instanceId &&
    !(selection.instanceId.endsWith(ANY_ACCOUNT) && source?.driver === target?.driver) &&\n`,
  ),
  // Agents and workflows look a fallback up among the real accounts: any of them with room will do.
  anchored("auto-as-fallback-import", LIMITS, LIMITS_IMPORT, `${LIMITS_IMPORT}  ANY_ACCOUNT,\n`),
  anchored(
    "auto-as-fallback",
    LIMITS,
    `  const fallback = input.providers.find(
    (entry) => entry.instanceId === input.fallbackSelection?.instanceId,
  );`,
    `  const fallbackSelection = input.fallbackSelection;
  const fallback =
    input.providers.find((entry) => entry.instanceId === fallbackSelection.instanceId) ??
    input.providers.find(
      (entry) =>
        fallbackSelection.instanceId === entry.driver + ANY_ACCOUNT &&
        entry.enabled &&
        entry.installed &&
        entry.auth.status !== "unauthenticated" &&
        isProviderAvailable(entry) &&
        entry.models.some(({ slug }) => slug === fallbackSelection.model) &&
        !exhaustedUsageWindow(entry, input.now, fallbackSelection.model) &&
        (!input.settings ||
          resolveProjectProviderInstanceEnabled(
            input.settings,
            input.projectId ?? null,
            entry.instanceId,
          )),
    );`,
  ),
  // Claude Code gives a model that is newer than this app no name, only its id.
  anchored(
    "model-name-import",
    CATALOG,
    CATALOG_IMPORT,
    `${CATALOG_IMPORT}import { modelName } from "@t3tools/fork-core/models";\n`,
  ),
  anchored(
    "model-name",
    CATALOG,
    `      name: routedModel ? (labels.get(resolvedId) ?? routedModel) : info.displayName.trim() || slug,`,
    `      name: modelName(
        routedModel ? (labels.get(resolvedId) ?? routedModel) : info.displayName.trim() || slug,
      ),`,
  ),
];
