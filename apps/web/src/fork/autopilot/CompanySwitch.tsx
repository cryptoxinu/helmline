import { COMPANY_SWITCH } from "@t3tools/fork-core/limits";

import { useCompanySwitch } from "../adapters/switching";
import { Switch } from "../kit/settings";

/** The same setting as in Settings, Threads, where the limits are shown. */
export function CompanySwitch() {
  const { isOn, change } = useCompanySwitch();
  return <CompanySwitchView isOn={isOn} onChange={change} />;
}

export function CompanySwitchView(props: {
  readonly isOn: boolean | null;
  readonly onChange: (isOn: boolean) => void;
}) {
  const { isOn, onChange } = props;
  const { title, detail } = COMPANY_SWITCH;
  if (isOn === null) return null;
  return (
    <label className="mt-8 flex items-center justify-between gap-4 rounded-xl border p-4">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <Switch
        aria-label={title}
        checked={isOn}
        onCheckedChange={(checked) => onChange(Boolean(checked))}
      />
    </label>
  );
}
