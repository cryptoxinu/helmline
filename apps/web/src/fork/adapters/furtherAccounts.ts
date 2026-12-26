// Finds the folders of further Claude accounts by name and adds them the way Add provider does.
// It lists folders only: no file is opened, so no sign-in is read.
import {
  deriveAvailableInstanceId,
  deriveInstanceId,
} from "@t3tools/client-runtime/provider-instance-ids";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { type Folder, type FoundAccount, furtherAccounts } from "@t3tools/fork-core/folders";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import { filesystemEnvironment } from "../../state/filesystem";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";

export type { EnvironmentId };

const DRIVER = ProviderDriverKind.make("claudeAgent");
const USUAL = ".claude";
/** Claude makes this folder in every account that has been used. */
const SIGN_OF_USE = "projects";

export interface FurtherAccounts {
  /** What people call the program whose accounts these are. */
  readonly program: string;
  /** @returns null when the Mac could not be asked */
  readonly find: () => Promise<ReadonlyArray<FoundAccount> | null>;
  /** @returns whether it was added */
  readonly add: (account: FoundAccount) => Promise<boolean>;
}

/** The folders that accounts use already. One without a folder of its own uses the usual one. */
function takenFolders(instances: ServerSettings["providerInstances"]): ReadonlyArray<string> {
  return Object.values(instances)
    .filter(({ driver }) => driver === DRIVER)
    .map(({ config }) => (config as { readonly homePath?: unknown } | undefined)?.homePath)
    .filter((path) => typeof path === "string");
}

export function useFurtherAccounts(environmentId: EnvironmentId): FurtherAccounts {
  const settings = useEnvironmentSettings(environmentId);
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const browse = useAtomQueryRunner(filesystemEnvironment.browse, {
    reportFailure: false,
    refresh: true,
  });
  const foldersAt = async (partialPath: string) => {
    const result = await browse({ environmentId, input: { partialPath } });
    if (result._tag === "Failure") return null;
    const { parentPath, entries } = result.value;
    const folders = entries.map(({ name, fullPath }): Folder => ({ name, path: fullPath }));
    return { parentPath, folders };
  };
  return {
    program: "Claude",
    find: async () => {
      const listed = await foldersAt(`~/${USUAL}`);
      if (listed === null) return null;
      const accounts = furtherAccounts({
        usual: USUAL,
        home: listed.parentPath,
        folders: listed.folders,
        taken: takenFolders(settings.providerInstances),
      });
      const used = await Promise.all(
        accounts.map(async ({ path }) => {
          const inside = await foldersAt(`${path}/`);
          return inside?.folders.some(({ name }) => name === SIGN_OF_USE) === true;
        }),
      );
      return accounts.filter((_, index) => used[index]);
    },
    add: async ({ label, path }) => {
      const known = new Set<string>([DRIVER, ...Object.keys(settings.providerInstances)]);
      const id = deriveAvailableInstanceId((name) => deriveInstanceId(DRIVER, name), label, known);
      const result = await persist({
        operation: "create",
        instanceId: ProviderInstanceId.make(id),
        instance: { driver: DRIVER, enabled: true, displayName: label, config: { homePath: path } },
      });
      return result._tag === "Success";
    },
  };
}
