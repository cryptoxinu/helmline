// "Claude Auto": one more account in the list that phones and the Mac see. Only they see it. The
// server puts a real account in its place before anything else looks; see `autoRouting.ts`.
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { type ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { ANY_ACCOUNT } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import { canRun } from "@t3tools/fork-core/adapters/modelAvailability";
import { MOVES_BETWEEN_ACCOUNTS } from "@t3tools/fork-core/adapters/vendors";

type Registry = ProviderRegistry.ProviderRegistry["Service"];

const autoId = (vendor: string) => ProviderInstanceId.make(`${vendor}${ANY_ACCOUNT}`);

/** The vendor whose accounts `id` stands for, or null when it is an account of its own. */
export const vendorOfAuto = (id: string): string | null =>
  [...MOVES_BETWEEN_ACCOUNTS].find((vendor) => autoId(vendor) === id) ?? null;

const isUsable = ({ enabled, installed, status }: ServerProvider) =>
  enabled && installed && status === "ready";

/** The accounts a thread may land on; with none, the first one speaks for itself. */
const usableOf = (accounts: ReadonlyArray<ServerProvider>) =>
  accounts.filter(
    (account, index) => index === 0 || (canRun(account) && account.status !== "error"),
  );

/** Every model that at least one account offers, in the order of the first account. */
function modelsOf(accounts: ReadonlyArray<ServerProvider>): ServerProvider["models"] {
  const bySlug = new Map(
    accounts.toReversed().flatMap(({ models }) => models.map((model) => [model.slug, model])),
  );
  const slugs = new Set(accounts.flatMap(({ models }) => models.map(({ slug }) => slug)));
  return [...slugs].flatMap((slug) => bySlug.get(slug) ?? []);
}

/** What every one of `lists` has: a thread may land on any of the accounts. */
const common = <T extends { readonly name: string }>(lists: ReadonlyArray<ReadonlyArray<T>>) =>
  (lists[0] ?? []).filter(({ name }) =>
    lists.every((list) => list.some((other) => other.name === name)),
  );

/** The same for one folder, as soon as every account has looked into it. */
function workspacesOf(accounts: ReadonlyArray<ServerProvider>) {
  return accounts[0]?.workspaceSnapshots?.flatMap((snapshot) => {
    const all = accounts.flatMap(
      ({ workspaceSnapshots = [] }) =>
        workspaceSnapshots.find(({ cwd }) => cwd === snapshot.cwd) ?? [],
    );
    if (all.length < accounts.length) return [];
    return {
      ...snapshot,
      skills: common(all.map(({ skills }) => skills)),
      slashCommands: common(all.map(({ slashCommands }) => slashCommands)),
    };
  });
}

/** Named field by field, so that no sign-in, address or limit of one account shows up under it. */
function entryFor(
  vendor: ProviderDriverKind,
  first: ServerProvider,
  accounts: ReadonlyArray<ServerProvider>,
): ServerProvider {
  const { showInteractionModeToggle, reportsContextWindow, supportedRuntimeModes } = first;
  const { supportsConversationRollback, workspaceRescannedAt } = first;
  const usable = usableOf(accounts);
  const workspaceSnapshots = workspacesOf(usable);
  return {
    instanceId: autoId(vendor),
    driver: vendor,
    displayName: `${PROVIDER_DISPLAY_NAMES[vendor] ?? vendor} Auto`,
    enabled: true,
    installed: first.installed,
    version: first.version,
    status: first.status,
    auth: { status: first.auth.status },
    checkedAt: first.checkedAt,
    models: modelsOf(accounts),
    slashCommands: common(usable.map(({ slashCommands }) => slashCommands)),
    skills: common(usable.map(({ skills }) => skills)),
    // Titles and commit messages are written outside a thread, where nothing puts an account in.
    supportsTextGeneration: false,
    ...(showInteractionModeToggle === undefined ? {} : { showInteractionModeToggle }),
    ...(reportsContextWindow === undefined ? {} : { reportsContextWindow }),
    ...(supportedRuntimeModes === undefined ? {} : { supportedRuntimeModes }),
    ...(supportsConversationRollback === undefined ? {} : { supportsConversationRollback }),
    ...(workspaceSnapshots === undefined ? {} : { workspaceSnapshots }),
    ...(workspaceRescannedAt === undefined ? {} : { workspaceRescannedAt }),
  };
}

const accountsOf = (providers: ReadonlyArray<ServerProvider>, vendor: string) => {
  const accounts = providers.filter(({ driver, enabled }) => driver === vendor && enabled);
  // The first usable one speaks for all of them.
  return accounts.toSorted((a, b) => Number(isUsable(b)) - Number(isUsable(a)));
};

/** Adds the entry behind the last account of each vendor that has more than one. */
export function withAutoEntries(
  providers: ReadonlyArray<ServerProvider>,
): ReadonlyArray<ServerProvider> {
  return [...MOVES_BETWEEN_ACCOUNTS].reduce((list, vendor) => {
    const accounts = accountsOf(list, vendor);
    const [first] = accounts;
    const isTaken = list.some(({ instanceId }) => instanceId === autoId(vendor));
    if (!first || accounts.length < 2 || isTaken) return list;
    const end = list.findLastIndex(({ driver }) => driver === vendor) + 1;
    return [...list.slice(0, end), entryFor(first.driver, first, accounts), ...list.slice(end)];
  }, providers);
}

/** The provider list as a phone or the Mac gets it. The rest of the server keeps the plain one. */
export function withAuto(registry: Registry): Registry {
  const add = Effect.map(withAutoEntries);
  /** The accounts that answer for the entry when a client asks about it by name. */
  const real = (id: ProviderInstanceId) =>
    registry.getProviders.pipe(
      Effect.map((providers) => {
        const vendor = vendorOfAuto(id);
        const isItself = vendor === null || providers.some(({ instanceId }) => instanceId === id);
        const accounts = isItself ? [] : usableOf(accountsOf(providers, vendor));
        return accounts.length === 0 ? [id] : accounts.map(({ instanceId }) => instanceId);
      }),
    );
  /** Asks each of them, and answers with the list as it is after the last. */
  const askAll = <E>(
    id: ProviderInstanceId,
    ask: (id: ProviderInstanceId) => Effect.Effect<ReadonlyArray<ServerProvider>, E>,
  ) =>
    real(id).pipe(
      Effect.flatMap((ids) => Effect.forEach(ids, ask, { concurrency: "unbounded" })),
      Effect.flatMap((lists) =>
        lists.length === 1 ? Effect.succeed(lists[0]!) : registry.getProviders,
      ),
      add,
    );
  return {
    ...registry,
    getProviders: add(registry.getProviders),
    streamChanges: registry.streamChanges.pipe(Stream.map(withAutoEntries)),
    refresh: (driver) => add(registry.refresh(driver)),
    refreshInstance: (id) => askAll(id, registry.refreshInstance),
    reloadSecretsAndRefresh: (id) => add(registry.reloadSecretsAndRefresh(id)),
    refreshWorkspaceSnapshot: (input) =>
      askAll(input.instanceId, (instanceId) =>
        registry.refreshWorkspaceSnapshot({ ...input, instanceId }),
      ),
  };
}
