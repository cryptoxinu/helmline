import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vite-plus/test";
import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsSection } from "../../components/usage/UsageLimits";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";

const updates = () =>
  vi
    .spyOn(serverEnvironment.updateSettings, "run")
    .mockReturnValue(Effect.succeed(DEFAULT_SERVER_SETTINGS));
const sent = (run: ReturnType<typeof updates>) => run.mock.calls.map(([, input]) => input);

const HOME = EnvironmentId.make("home");
const WORK = EnvironmentId.make("work");

const mac = (label: string, switchProvidersAtLimit: boolean) => ({
  entry: { target: { label } },
  serverConfig: {
    providers: [],
    settings: { ...DEFAULT_SERVER_SETTINGS, switchProvidersAtLimit },
  },
});

const connected = (home: boolean, work: boolean) =>
  vi.spyOn(environmentPresentations.presentationsWithProvidersAtom, "read").mockReturnValue(
    new Map([
      [HOME, mac("Home", home)],
      [WORK, mac("Work", work)],
    ]) as never,
  );

const show = (selected: EnvironmentId[]) =>
  render(
    <RegistryContext.Provider value={AtomRegistry.make()}>
      <UsageLimitsSection
        selectedEnvironmentIds={new Set(selected)}
        hiddenProviders={new Set()}
        now={0}
      />
    </RegistryContext.Provider>,
  );

it("changes only the Macs that are selected", async () => {
  using run = updates();
  using _macs = connected(false, false);
  await using screen = await show([HOME]);
  await screen.getByRole("switch").click({ timeout: 3000 });
  const patch = { switchProvidersAtLimit: true };
  expect(sent(run)).toEqual([{ environmentId: HOME, input: { patch } }]);
});

it("does not look off while it is on for one of the Macs, and a click then turns it off", async () => {
  using run = updates();
  using _macs = connected(false, true);
  await using screen = await show([HOME, WORK]);
  await expect.element(screen.getByText("Now on for Work only.")).toBeVisible();
  await expect.element(screen.getByRole("switch")).toBeChecked();
  await screen.getByRole("switch").click({ timeout: 3000 });
  const patch = { switchProvidersAtLimit: false };
  expect(sent(run)).toEqual(
    [HOME, WORK].map((environmentId) => ({ environmentId, input: { patch } })),
  );
});
