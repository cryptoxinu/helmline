import { COMPANY_SWITCH } from "@t3tools/fork-core/limits";

import { useCompanySwitch } from "../adapters/switching";
import { Switch } from "../kit/settings";

/** The same setting as in Settings, Threads, for the Macs whose limits are shown. */
export function CompanySwitch(props: {
  readonly presentations: Parameters<typeof useCompanySwitch>[0];
}) {
  const { macs, change } = useCompanySwitch(props.presentations);
  const { title, detail } = COMPANY_SWITCH;
  const on = macs.filter(({ isOn }) => isOn);
  const names = on.map(({ name }) => name).join(", ");
  if (macs.length === 0) return null;
  return (
    <label className="mt-8 flex items-center justify-between gap-4 rounded-xl border p-4">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
        {on.length === 0 || on.length === macs.length ? null : (
          <span className="block text-xs font-medium">{`Now on for ${names} only.`}</span>
        )}
      </span>
      <Switch
        aria-label={title}
        // On for one of them is not off: a click takes it back everywhere.
        checked={on.length > 0}
        onCheckedChange={(checked) => change(Boolean(checked))}
      />
    </label>
  );
}
