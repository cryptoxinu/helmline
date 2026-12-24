// Settings, Providers: finds the other accounts of a program on this Mac, so that each is added with one
// click instead of by typing the path of its folder.
import type { FoundAccount } from "@t3tools/fork-core/folders";
import { useState } from "react";

import {
  type EnvironmentId,
  type FurtherAccounts,
  useFurtherAccounts,
} from "../adapters/furtherAccounts";
import { Button, SettingsRow, SettingsSection } from "../kit/settings";

type State =
  | { readonly is: "idle" | "looking" | "failed" }
  | { readonly is: "found"; readonly accounts: ReadonlyArray<FoundAccount> };

const IDLE: State = { is: "idle" };

function resultInWords(state: State, added: number): string | null {
  if (state.is === "failed") return "Your Mac did not answer. Try again.";
  if (state.is !== "found") return null;
  if (state.accounts.length > 0) return "Found these. Add the ones you want to use.";
  if (added > 0) return "All of them are added.";
  return "No others found. To sign in to a new one, use Add provider.";
}

export function FindAccounts(props: { readonly environmentId: EnvironmentId }) {
  return <AccountFinder {...useFurtherAccounts(props.environmentId)} />;
}

export function AccountFinder({ program, find, add }: FurtherAccounts) {
  const [state, setState] = useState<State>(IDLE);
  const [adding, setAdding] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [added, setAdded] = useState(0);

  const look = async () => {
    setState({ is: "looking" });
    setFailed(null);
    setAdded(0);
    const accounts = await find();
    setState(accounts === null ? { is: "failed" } : { is: "found", accounts });
  };
  const addOne = async (account: FoundAccount) => {
    setAdding(account.path);
    setFailed(null);
    const isAdded = await add(account);
    setAdding(null);
    if (!isAdded) return setFailed(account.path);
    setAdded((count) => count + 1);
    setState((now) =>
      now.is === "found"
        ? { is: "found", accounts: now.accounts.filter(({ path }) => path !== account.path) }
        : now,
    );
  };

  const accounts = state.is === "found" ? state.accounts : [];
  return (
    <SettingsSection title="Other accounts">
      <SettingsRow
        title={`Other ${program} accounts on this Mac`}
        description="Looks for their folders by name. It opens no files and reads no sign-ins."
        status={<span role="status">{resultInWords(state, added)}</span>}
        control={
          <Button
            size="xs"
            variant="outline"
            disabled={state.is === "looking"}
            onClick={() => void look()}
          >
            {state.is === "looking"
              ? "Looking…"
              : state.is === "idle"
                ? "Find accounts"
                : "Look again"}
          </Button>
        }
      />
      {accounts.map((account) => (
        <SettingsRow
          key={account.path}
          title={account.label}
          description={<span className="break-all">{account.path}</span>}
          status={failed === account.path ? "Could not be added. Try again." : null}
          control={
            <Button
              size="xs"
              aria-label={`Add ${account.label}`}
              disabled={adding !== null}
              onClick={() => void addOne(account)}
            >
              {adding === account.path ? "Adding…" : "Add"}
            </Button>
          }
        />
      ))}
    </SettingsSection>
  );
}
