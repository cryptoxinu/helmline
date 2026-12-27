// A handoff also says which tasks are open and which delegates still run. See apps/server/src/fork/openWork.
import { anchored } from "./identity-edits.mjs";

const start = "apps/server/src/orchestration-v2/ProviderTurnStartService.ts";

export const edits = [
  anchored(
    "open-work-import",
    start,
    'import * as ServerConfig from "../config.ts";',
    `import * as ServerConfig from "../config.ts";
import { withOpenWork } from "../fork/openWork/adapters/openWork.ts";`,
  ),
  // Every check whether the handoff fits asks for this budget, and so does the delivery.
  anchored(
    "open-work-room",
    start,
    /        return \{\n          sameNativeThread,\n          handoffUsage,\n          deliveredItemIds,\n([^;]*;\n          \}\)),\n        \};\n      \};/,
    `        // What the history leaves out: delivered items, and the tasks that the note names.
        const leftOut = new Set(deliveredItemIds);
        return {
          sameNativeThread,
          handoffUsage,
          deliveredItemIds: leftOut,
$1.pipe(
            Effect.flatMap((room) =>
              withOpenWork({
                store: projectionStore,
                threadId: projection.thread.id,
                runs: handoffRuns,
                handoffs: slashCommand ? [] : effectiveHandoffs,
                room,
              }),
            ),
            Effect.map(({ note, room, named }) => {
              openWorkNote = note;
              leftOut.clear();
              for (const id of [...deliveredItemIds, ...named]) leftOut.add(id);
              return room;
            }),
          ),
        };
      };
      let openWorkNote = "";`,
  ),
  anchored(
    "open-work-note",
    start,
    "          const context = [delivery.context, sideChatContext, turnContext]",
    "          const context = [delivery.context, sideChatContext, openWorkNote, turnContext]",
  ),
];
