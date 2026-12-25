import { optionLabel } from "@t3tools/fork-core/questions";

import { AppText } from "../../components/ui/AppText";

/** The agent's own pick is marked; its words stay in the answer that is sent. */
export function OptionLabel({ label }: { readonly label: string }) {
  const { text, recommended } = optionLabel(label);
  if (!recommended) return text;
  return (
    <>
      {text}
      <AppText className="text-xs font-t3-semibold text-primary-text">{"  Recommended"}</AppText>
    </>
  );
}
