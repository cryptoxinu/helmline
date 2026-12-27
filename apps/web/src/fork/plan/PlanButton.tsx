// Plan first: the agent reads, asks and proposes, and changes nothing until you tap Build.
import { planButton, type PlanFacts } from "@t3tools/fork-core/plan";
import { ListChecksIcon } from "lucide-react";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";

import {
  type ModelSelection,
  type PlanTarget,
  usePlanFacts,
  useSetPlan,
  useUsualPlanner,
} from "../adapters/plan";
import { ComposerControl, ComposerControlIcon, type ComposerControlSize } from "../kit/composer";
import { Hint } from "../kit/Hint";

function hint(facts: PlanFacts): string {
  const { on, why } = planButton(facts);
  if (why === "offline") return "Not connected";
  if (why === "readOnly") return "This connection cannot change threads";
  if (why === "working") return "You can change this when the turn ends";
  if (why === "cannotPlan" && !on)
    return "This agent cannot plan. Plan with another model; this one can build it.";
  return on ? "Planning. Click to turn off (⇧Tab)" : "Plan first, build when you say so (⇧Tab)";
}

/** Shift+Tab in the message box, as in the agents' own command-line tools. */
function useShiftTab(toggle: () => void) {
  const button = useRef<HTMLButtonElement>(null);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey;
    const isTyping = event.target instanceof HTMLElement && event.target.isContentEditable;
    if (event.key !== "Tab" || !event.shiftKey || !isPlain || !isTyping) return;
    if (event.defaultPrevented) return;
    event.preventDefault();
    toggle();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Listens to the message box around the button, which is upstream's DOM.
  useEffect(() => {
    const form = button.current?.closest("form");
    form?.addEventListener("keydown", onKey);
    return () => form?.removeEventListener("keydown", onKey);
  }, []);
  return button;
}

/** Below this width of the message box the word goes, so that the model's name keeps its place. */
const NARROW = 520;

/** Goes by the whole message box: its width does not depend on ours, so the word cannot flicker. */
function useIsNarrow(button: RefObject<HTMLButtonElement | null>): boolean {
  const [isNarrow, setNarrow] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The width of upstream's DOM around the button.
  useEffect(() => {
    const form = button.current?.closest("form");
    if (!form) return;
    const observer = new ResizeObserver(() => setNarrow(form.clientWidth < NARROW));
    observer.observe(form);
    return () => observer.disconnect();
  }, [button]);
  return isNarrow;
}

export function PlanSwitch(props: {
  readonly facts: PlanFacts;
  readonly size: ComposerControlSize;
  readonly onChange: (on: boolean) => void;
}) {
  const { facts, size, onChange } = props;
  const { on, enabled } = planButton(facts);
  const toggle = () => {
    if (enabled) onChange(!on);
  };
  const button = useShiftTab(toggle);
  const isNarrow = useIsNarrow(button);
  return (
    <Hint text={hint(facts)} side="top">
      <ComposerControl
        ref={button}
        size={size}
        aria-label="Plan"
        aria-pressed={on}
        aria-disabled={!enabled}
        onClick={toggle}
        // The row counts the width of an element with this name before it hides anything.
        data-resting-controls-separator
        className={`aria-pressed:bg-info/12 aria-pressed:text-info-foreground aria-pressed:hover:bg-info/20 aria-pressed:hover:text-info-foreground [&[aria-pressed=true]_svg]:text-info-foreground ${enabled ? "" : "cursor-default opacity-64"}`}
      >
        <ComposerControlIcon icon={ListChecksIcon} size={size} />
        {isNarrow ? null : "Plan"}
      </ComposerControl>
    </Hint>
  );
}

export function PlanButton(
  props: PlanTarget & {
    readonly size: ComposerControlSize;
    readonly onModel: (
      instanceId: ModelSelection["instanceId"],
      model: ModelSelection["model"],
    ) => void;
  },
) {
  const { threadRef, draftId, selection, size, onModel } = props;
  const facts = usePlanFacts(props);
  const setPlan = useSetPlan(threadRef, draftId);
  const planner = useUsualPlanner(props);
  const before = useRef<ModelSelection | null>(null);
  const pick = (model: ModelSelection) => onModel(model.instanceId, model.model);
  // A new thread takes the model that planned last time, and gives the earlier one back.
  const change = (on: boolean) => {
    void setPlan(on ? "plan" : "default");
    if (draftId === null) return;
    if (on && planner !== null) {
      before.current = selection;
      pick(planner.selection);
    } else if (!on && before.current !== null) {
      pick(before.current);
      before.current = null;
    }
  };
  return <PlanSwitch facts={facts} size={size} onChange={change} />;
}
