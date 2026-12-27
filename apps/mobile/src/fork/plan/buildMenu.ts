// The menu beside Build: who builds, and how hard it thinks. The choice stays for the next plan.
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
function effortMenu({ usual, planner }: Builders): RowMenu {
  const { effort } = usual;
  if (effort === null) return [];
  const subactions = effort.levels.map(({ id, label }) => ({
    id: `${EFFORT}${id}`,
    title: label,
    ...(id === effort.usual
      ? { subtitle: usual.key === planner.key ? "As planned" : "Default" }
      : {}),
    state: id === effort.chosen ? ("on" as const) : ("off" as const),
  }));
  return [{ id: "effort", title: `Effort: ${effortWords(usual)}`, subactions }];
}

export function buildMenu(builders: Builders): RowMenu {
  const { planner, usual, groups } = builders;
  const chosen = usual.key;
  return [
    {
      id: "who",
      title: "Who builds",
      displayInline: true,
      subactions: [
        itemFor(planner, `Planner · ${planner.account}`, chosen),
        ...(usual.key === planner.key ? [] : [itemFor(usual, usual.account, chosen)]),
        ...effortMenu(builders),
        ...groups.map(({ account, builders }, index) => ({
          id: `account:${index}`,
          title: account,
          subactions: builders.map((builder) => itemFor(builder, "", chosen)),
        })),
      ],
    },
    { id: "note", title: "Add a Note…", image: "text.bubble" },
  ];
}

/** What the button does at this moment. */
export interface Offer {
  readonly label: string;
  readonly canBuild: boolean;
}

/** The phone's own prompt stays open while the thread goes on, so its answer is held against what is offered by then. */
export const stillOffered = (shown: string, { label, canBuild }: Offer): boolean =>
  canBuild && label === shown;

/** The builder that a menu entry stands for. */
export function pickedBuilder(id: string, { planner, usual, groups }: Builders): Builder | null {
  if (!id.startsWith(PICK)) return null;
  const all = [planner, usual, ...groups.flatMap(({ builders }) => builders)];
  return all.find(({ key }) => `${PICK}${key}` === id) ?? null;
}

/** The effort that a menu entry stands for. */
export const pickedEffort = (id: string): string | null =>
  id.startsWith(EFFORT) ? id.slice(EFFORT.length) : null;
