// Who builds the plan, and where. The choice stays for the next plan.
import { ChevronDownIcon } from "lucide-react";

import type { Builders } from "../adapters/plan";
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

export function BuildMenu(props: {
  readonly builders: Builders;
  readonly disabled: boolean;
  readonly onNewThread: () => void;
  readonly onNote: () => void;
  /** Null when the plan has no steps to choose from. */
  readonly onSteps: (() => void) | null;
}) {
  const { builders, disabled, onNewThread, onNote, onSteps } = props;
  const { planner, usual, groups, choose } = builders;
  const chosen = usual.builder.key;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            aria-label="Choose who builds and where"
            disabled={disabled}
          />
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
          {usual.isPlanner ? null : (
            <Choice
              builder={usual.builder}
              detail={usual.builder.account}
              chosen={chosen}
              onChoose={choose}
            />
          )}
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
                    detail={builder.fitsThread ? "" : "New thread"}
                    chosen={chosen}
                    onChoose={choose}
                  />
                ))}
              </MenuSubPopup>
            </MenuSub>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuItem onClick={onNewThread}>Build in a new thread</MenuItem>
        {onSteps === null ? null : <MenuItem onClick={onSteps}>Choose steps…</MenuItem>}
        <MenuItem onClick={onNote}>Add a note for the builder…</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
