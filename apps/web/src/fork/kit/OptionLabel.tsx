import { optionLabel } from "@t3tools/fork-core/questions";

/** The agent's own pick gets a tag; its words stay in the answer that is sent. */
export function OptionLabel({ label }: { readonly label: string }) {
  const { text, recommended } = optionLabel(label);
  if (!recommended) return text;
  return (
    <>
      {text}
      <span className="ms-2 rounded-full bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">
        Recommended
      </span>
    </>
  );
}
