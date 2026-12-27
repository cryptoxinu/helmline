// A handoff also says which tasks are open and which delegates still run. See apps/server/src/fork/openWork.
import { anchored } from "./identity-edits.mjs";

const start = "apps/server/src/orchestration-v2/ProviderTurnStartService.ts";

export const edits = [
  anchored(
    "open-work-import",
    start,
    'import * as ServerConfig from "../config.ts";',
    `import * as ServerConfig from "../config.ts";
import { openWork, turnsHandedOver } from "../fork/openWork/adapters/openWork.ts";`,
  ),
  anchored(
    "open-work-note",
    start,
    "          const context = [delivery.context, sideChatContext, turnContext]",
    `          const openWorkContext =
            effectiveHandoffs.length > 0 && !compact && !slashCommand
              ? yield* openWork(
                  projectionStore,
                  projection.thread.id,
                  turnsHandedOver(projection.runs, effectiveHandoffs),
                )
              : "";
          const context = [delivery.context, sideChatContext, openWorkContext, turnContext]`,
  ),
];
