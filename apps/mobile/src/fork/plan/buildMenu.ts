// The menu beside Build: who builds, and where. The choice stays for the next plan.
import type { Builders } from "../adapters/plan";
import type { RowMenu } from "../kit/RowActions";

type Builder = Builders["planner"];

const PICK = "pick:";

const itemFor = (builder: Builder, detail: string, chosen: string) => ({
  id: `${PICK}${builder.key}`,
  title: builder.label,
  ...(detail === "" ? {} : { subtitle: detail }),
  state: builder.key === chosen ? ("on" as const) : ("off" as const),
});

export function buildMenu({ planner, usual, groups }: Builders, hasSteps: boolean): RowMenu {
  const chosen = usual.builder.key;
  return [
    {
      id: "who",
      title: "Who builds",
      displayInline: true,
      subactions: [
        itemFor(planner, `Planner · ${planner.account}`, chosen),
        ...(usual.isPlanner ? [] : [itemFor(usual.builder, usual.builder.account, chosen)]),
        ...groups.map(({ account, builders }, index) => ({
          id: `account:${index}`,
          title: account,
          subactions: builders.map((builder) =>
            itemFor(builder, builder.fitsThread ? "" : "In a new thread", chosen),
          ),
        })),
      ],
    },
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
