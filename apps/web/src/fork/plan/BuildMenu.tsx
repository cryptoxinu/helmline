// Who builds the plan, and how hard it thinks. The choice stays for the next plan.
import { ChevronDownIcon } from "lucide-react";

import { type Builders, effortWords } from "../adapters/plan";
import { Button } from "../kit/settings";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../kit/menu";

type Builder = Builders["planner"];

function Choice(props: {
  readonly builder: Builder;
  readonly detail: string;
  readonly chosen: string;
  readonly onChoose: (builder: Builder) => void;
}) {
  const { builder, detail, chosen, onChoose } = props;
  return (
    <MenuCheckboxItem
      checked={builder.key === chosen}
      closeOnClick
      onClick={() => onChoose(builder)}
      className="min-w-56"
    >
      <span className="flex min-w-0 items-baseline justify-between gap-4">
        <span className="truncate">{builder.label}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{detail}</span>
      </span>
    </MenuCheckboxItem>
  );
}

/** How hard the chosen builder thinks. */
function EffortChoice({ builders }: { readonly builders: Builders }) {
  const { usual, planner } = builders;
  const { effort } = usual;
  if (effort === null) return null;
  return (
    <MenuSub>
      <MenuSubTrigger>
        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-4">
          <span>Effort</span>
          <span className="shrink-0 text-xs text-muted-foreground">{effortWords(usual)}</span>
        </span>
      </MenuSubTrigger>
      <MenuSubPopup>
        {effort.levels.map(({ id, label }) => (
          <MenuCheckboxItem
            key={id}
            checked={id === effort.chosen}
            closeOnClick
            onClick={() => builders.chooseEffort(id)}
            className="min-w-40"
          >
            <span className="flex min-w-0 items-baseline justify-between gap-4">
              <span>{label}</span>
              {id === effort.usual ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {usual.key === planner.key ? "As planned" : "Default"}
                </span>
              ) : null}
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuSubPopup>
    </MenuSub>
  );
}

export function BuildMenu(props: {
  readonly builders: Builders;
  readonly disabled: boolean;
  readonly onNote: () => void;
}) {
  const { builders, disabled, onNote } = props;
  const { planner, usual, groups, choose } = builders;
  const chosen = usual.key;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button type="button" size="icon-xs" aria-label="Choose who builds" disabled={disabled} />
        }
      >
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="end" side="top">
        <MenuGroup>
          <MenuGroupLabel>Who builds</MenuGroupLabel>
          <Choice
            builder={planner}
            detail={`Planner · ${planner.account}`}
            chosen={chosen}
            onChoose={choose}
          />
          {usual.key === planner.key ? null : (
            <Choice builder={usual} detail={usual.account} chosen={chosen} onChoose={choose} />
          )}
          <EffortChoice builders={builders} />
        </MenuGroup>
        <MenuGroup>
          <MenuGroupLabel>Another model</MenuGroupLabel>
          {groups.map(({ account, builders: models }) => (
            <MenuSub key={models[0]?.key ?? account}>
              <MenuSubTrigger>{account}</MenuSubTrigger>
              <MenuSubPopup>
                {models.map((builder) => (
                  <Choice
                    key={builder.key}
                    builder={builder}
                    detail=""
                    chosen={chosen}
                    onChoose={choose}
                  />
                ))}
              </MenuSubPopup>
            </MenuSub>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuItem onClick={onNote}>Add a note for the builder…</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
