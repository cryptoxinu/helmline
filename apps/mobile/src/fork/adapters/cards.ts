// The home screen widget, and one card on the Lock Screen for every Mac with work under way. The
// phone fills the widget while the app is open. It only starts a card; its Mac keeps it current.
import { cardThread, makeCard, type Card, type CardThread } from "@t3tools/fork-core/card";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import type { LiveActivity } from "expo-widgets";
import { useEffect } from "react";

import {
  getAgentLiveActivities,
  startAgentLiveActivity,
} from "../../features/agent-awareness/agentLiveActivity";
import { appAtomRegistry } from "../../state/atom-registry";
import type { AgentActivityProps } from "../../widgets/AgentActivity";
import type { AgentActivityWidgetSource } from "../../widgets/agentActivityWidgetTimeline";
import { publishAgentActivityWidget } from "../../widgets/publishAgentActivityWidget";
import { factsOf, type HomeProps } from "./threads";

type Shown = LiveActivity<AgentActivityProps>;
type Snapshot = Extract<AgentActivityWidgetSource, { kind: "snapshot" }>;

const NAME = "Helmline";
/** Without news for this long, iOS greys a card out. */
const GREYS_OUT_AFTER_MS = 10 * 60_000;

/** Where Apple finds the card of each Mac. The Macs are told together with the phone's address. */
export const cardAddressesAtom = Atom.make<ReadonlyMap<EnvironmentId, string>>(new Map()).pipe(
  Atom.keepAlive,
);

const setAddress = (environmentId: EnvironmentId, address: string | null) => {
  const known = appAtomRegistry.get(cardAddressesAtom);
  if ((known.get(environmentId) ?? null) === address) return;
  const next = new Map(known);
  if (address === null) next.delete(environmentId);
  else next.set(environmentId, address);
  appAtomRegistry.set(cardAddressesAtom, next);
};

/** The cards of this start of the app. Those of an earlier start are ended before it shows. */
const cards = new Map<EnvironmentId, Shown>();

function startCard(environmentId: EnvironmentId, card: Card): void {
  const greysOutAt = new Date(Date.now() + GREYS_OUT_AFTER_MS);
  let shown: Shown | null;
  try {
    shown = startAgentLiveActivity(card, greysOutAt);
  } catch {
    // Turned off for this app in iOS Settings, or iOS shows as many as it allows.
    return;
  }
  if (shown === null) return;
  cards.set(environmentId, shown);
  // iOS may give the card another address later.
  shown.addPushTokenListener(({ pushToken }) => {
    if (cards.get(environmentId) === shown) setAddress(environmentId, pushToken);
  });
  void shown.getPushToken().then((address) => {
    if (address !== null && cards.get(environmentId) === shown) setAddress(environmentId, address);
  });
}

function dropCard(environmentId: EnvironmentId): void {
  cards.delete(environmentId);
  setAddress(environmentId, null);
}

function keepCards(rows: ReadonlyArray<CardThread>, macs: ReadonlySet<EnvironmentId>): void {
  const alive = new Set(getAgentLiveActivities().map((one) => one.getId()));
  for (const [environmentId, shown] of cards) {
    const isWanted = macs.has(environmentId);
    if (isWanted && alive.has(shown.getId())) continue;
    if (!isWanted) void shown.end("immediate").catch(() => undefined);
    dropCard(environmentId);
  }
  for (const environmentId of macs) {
    if (cards.has(environmentId)) continue;
    // What Apple gets to see later has no project in it, so the first card has none either.
    const own = rows
      .filter((row) => row.environmentId === environmentId)
      .map((row) => ({ ...row, project: null }));
    const card = makeCard(NAME, own, Date.now());
    if (card.activeCount > 0) startCard(environmentId, card);
  }
}

let published = "";

function fillWidget(rows: ReadonlyArray<CardThread>): void {
  const card = makeCard(NAME, rows, Date.now());
  const text = JSON.stringify(card);
  if (text === published) return;
  published = text;
  // The same shape; upstream's type only adds brands to the ids.
  const aggregate = card as unknown as Snapshot["aggregate"];
  void publishAgentActivityWidget({ kind: "snapshot", aggregate }).catch((error: unknown) => {
    published = "";
    console.warn("[widget] could not be filled", error);
  });
}

/** Mounted once, with the first tab. @param macs those that may keep a card current */
export function useShowOutside(home: HomeProps, macs: ReadonlySet<EnvironmentId>): void {
  const { threads, projects } = home;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- iOS draws the widget and the cards; this hands it what the threads say now.
  useEffect(() => {
    const now = new Date().toISOString();
    const all = threads
      .filter((thread) => thread.archivedAt === null)
      .map((thread) => {
        const project = projects.find(
          ({ environmentId, id }) =>
            environmentId === thread.environmentId && id === thread.projectId,
        );
        return { thread, facts: factsOf(thread, project?.title ?? null, now) };
      });
    // Out of reach is not the same as at rest: what was last known stays until it greys out.
    const reached = all.filter(({ facts }) => facts.status !== "offline");
    if (reached.length === 0) return;
    const rows = reached.flatMap(({ thread, facts }) => {
      const row = cardThread(facts, thread.environmentId, thread.id);
      return row === null ? [] : [row];
    });
    fillWidget(rows);
    keepCards(rows, macs);
  }, [threads, projects, macs]);
}
