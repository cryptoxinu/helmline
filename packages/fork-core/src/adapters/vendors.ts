import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";

/** Vendors whose threads go from one of their accounts to another by themselves. */
export const MOVES_BETWEEN_ACCOUNTS: ReadonlySet<string> = new Set(["claudeAgent", "codex"]);

/** Vendors with one more entry in the list, "Auto", that stands for all their accounts. */
export const HAS_AUTO: ReadonlySet<string> = new Set(["claudeAgent"]);

const names = [...MOVES_BETWEEN_ACCOUNTS].map(
  (vendor) => PROVIDER_DISPLAY_NAMES[ProviderDriverKind.make(vendor)] ?? vendor,
);

/** What the switch for own accounts does, with the companies it covers. */
export const ACCOUNT_SWITCH_DETAIL = `When a ${names.join(" or ")} account runs out, its threads go on with your other account of the same company.`;
