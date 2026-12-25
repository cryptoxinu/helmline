// The agent's questions, as the person sees them.

const MARK = /\s*\(recommended\)\s*$/i;

/** Agents end the label of the option they would pick with "(Recommended)". */
export function optionLabel(label: string): {
  readonly text: string;
  readonly recommended: boolean;
} {
  const text = label.replace(MARK, "");
  return text === "" || text === label
    ? { text: label, recommended: false }
    : { text, recommended: true };
}
