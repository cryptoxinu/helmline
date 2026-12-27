// Plan first: the agent reads, asks and proposes, and changes nothing until you tap Build.
import { planButton, type Why } from "@t3tools/fork-core/plan";
import { useRef } from "react";

import {
  type ModelSelection,
  pickModel,
  type Thread,
  useMac,
  usePlanFacts,
  useSetPlan,
  usualPlanner,
} from "../adapters/plan";
import { PLAN_ICON, RoundSwitch } from "../kit/composer";
import { say } from "../kit/say";

const WHY: Readonly<Record<Why, readonly [title: string, body: string]>> = {
  working: ["Not while it works", "You can change Plan when this turn ends."],
  cannotPlan: ["This agent cannot plan", "Plan with another model. This one can build the plan."],
  offline: ["Not connected to your Mac", "Plan can change once the phone reaches it again."],
  readOnly: ["Only for reading", "This phone may not change threads on that Mac."],
};

export function PlanButton(props: {
  readonly thread: Thread;
  /** Set while the task has not been sent yet. */
  readonly draftKey: string | null;
  readonly isLarge: boolean;
}) {
  const { thread, draftKey, isLarge } = props;
  const { on, enabled, why } = planButton(usePlanFacts(thread, draftKey));
  const setPlan = useSetPlan(thread, draftKey);
  const planner = usualPlanner(useMac(thread), thread);
  const before = useRef<ModelSelection | null>(null);

  const change = () => {
    if (!enabled) {
      if (why !== null) say(...WHY[why]);
      return;
    }
    void setPlan(on ? "default" : "plan");
    if (draftKey === null) return;
    // A new task takes the model that planned last time, and gives the earlier one back.
    if (!on && planner !== null) {
      before.current = thread.modelSelection;
      pickModel(draftKey, planner);
    } else if (on && before.current !== null) {
      pickModel(draftKey, before.current);
      before.current = null;
    }
  };

  return (
    <RoundSwitch
      icon={PLAN_ICON}
      label="Plan first"
      hint="The agent proposes a plan and builds it when you say so"
      on={on}
      isDim={!enabled}
      isLarge={isLarge}
      onPress={change}
    />
  );
}
