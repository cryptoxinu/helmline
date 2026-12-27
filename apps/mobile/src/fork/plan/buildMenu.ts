// The menu beside Build: who builds, how hard it thinks, and where. The choice stays for the next plan.
import { effortWords } from "@t3tools/fork-core/adapters/builders";

import type { Builders } from "../adapters/plan";
import type { RowMenu } from "../kit/RowActions";

type Builder = Builders["planner"];

const PICK = "pick:";
const EFFORT = "effort:";

const itemFor = (builder: Builder, detail: string, chosen: string) => ({
  id: `${PICK}${builder.key}`,
  title: builder.label,
  ...(detail === "" ? {} : { subtitle: detail }),
  state: builder.key === chosen ? ("on" as const) : ("off" as const),
});

/** How hard the chosen builder thinks. */
function effortMenu({ usual }: Builders): RowMenu {
  const { effort } = usual.builder;
  if (effort === null) return [];
  const subactions = effort.levels.map(({ id, label }) => ({
    id: `${EFFORT}${id}`,
    title: label,
    ...(id === effort.usual ? { subtitle: usual.isPlanner ? "As planned" : "Default" } : {}),
    state: id === effort.chosen ? ("on" as const) : ("off" as const),
  }));
  return [{ id: "effort", title: `Effort: ${effortWords(usual.builder)}`, subactions }];
}

export function buildMenu(builders: Builders, hasSteps: boolean): RowMenu {
  const { planner, usual, groups } = builders;
  const chosen = usual.builder.key;
  return [
    {
      id: "who",
      title: "Who builds",
      displayInline: true,
      subactions: [
        itemFor(planner, `Planner · ${planner.account}`, chosen),
        ...(usual.isPlanner ? [] : [itemFor(usual.builder, usual.builder.account, chosen)]),
        ...effortMenu(builders),
        ...groups.map(({ account, builders }, index) => ({
          id: `account:${index}`,
          title: account,
          subactions: builders.map((builder) =>
            itemFor(builder, builder.fitsThread ? "" : "In a new thread", chosen),
          ),
        })),
      ],
    },
    { id: "orchestrate", title: "Orchestrate with Agents", image: "person.3" },
    { id: "direct", title: "Build Directly", image: "hammer" },
    { id: "newThread", title: "Build in a New Thread", image: "square.and.pencil" },
    ...(hasSteps ? [{ id: "steps", title: "Choose Steps…", image: "list.number" as const }] : []),
    { id: "note", title: "Add a Note…", image: "text.bubble" },
  ];
}

/** The builder that a menu entry stands for. */
export function pickedBuilder(id: string, { planner, usual, groups }: Builders): Builder | null {
  if (!id.startsWith(PICK)) return null;
  const all = [planner, usual.builder, ...groups.flatMap(({ builders }) => builders)];
  return all.find(({ key }) => `${PICK}${key}` === id) ?? null;
}

/** The effort that a menu entry stands for. */
export const pickedEffort = (id: string): string | null =>
  id.startsWith(EFFORT) ? id.slice(EFFORT.length) : null;
