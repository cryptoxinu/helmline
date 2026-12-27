// The home screen widget, and one card on the Lock Screen for every Mac with work under way. The
// phone fills the widget while the app is open. It only starts a card; its Mac keeps it current.
import { cardThread, makeCard, type Card, type CardThread } from "@t3tools/fork-core/card";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import type { LiveActivity } from "expo-widgets";
import { useEffect } from "react";

import {
  getAgentLiveActivities,
  startAgentLiveActivity,
} from "../../features/agent-awareness/agentLiveActivity";
import { useThreadListNow } from "../../features/threads/use-thread-list-now";
import { appAtomRegistry } from "../../state/atom-registry";
import { useNavigationThreadShells, useProjects } from "../../state/entities";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import type { AgentActivityProps } from "../../widgets/AgentActivity";
import type { AgentActivityWidgetSource } from "../../widgets/agentActivityWidgetTimeline";
import { publishAgentActivityWidget } from "../../widgets/publishAgentActivityWidget";
import { factsOf } from "@t3tools/fork-core/adapters/threads";

type Shown = LiveActivity<AgentActivityProps>;
type Snapshot = Extract<AgentActivityWidgetSource, { kind: "snapshot" }>;

const NAME = "Helmline";
/** Without news for this long, iOS greys a card out. */
const GREYS_OUT_AFTER_MS = 10 * 60_000;
/** The widget calls itself out of date after as long; while the app is open it is said again. */
const WIDGET_AGAIN_AFTER_MS = 8 * 60_000;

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

/** The cards of this start of the app. Those of an earlier start end at the first look. */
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

interface Row extends CardThread {
  /** One stretch of work in a thread, or null when it is over. */
  readonly work: string | null;
}

/** What was under way on each Mac when its card was last seen. */
const seenWork = new Map<EnvironmentId, ReadonlySet<string>>();
/** The same for a card that is gone. Swiped away, only other work brings one back. */
const leftWork = new Map<EnvironmentId, ReadonlySet<string>>();

/** Ends cards that iOS kept from an earlier start: nobody knows any more which Mac they are of. */
function endStrays(alive: ReadonlyArray<Shown>): void {
  const known = new Set([...cards.values()].map((shown) => shown.getId()));
  for (const shown of alive) {
    if (!known.has(shown.getId())) void shown.end("immediate").catch(() => undefined);
  }
}

function endUnwanted(macs: ReadonlySet<EnvironmentId>): void {
  for (const [environmentId, shown] of cards) {
    if (macs.has(environmentId)) continue;
    void shown.end("immediate").catch(() => undefined);
    dropCard(environmentId);
  }
}

function keepCard(environmentId: EnvironmentId, rows: ReadonlyArray<Row>, isShown: boolean): void {
  const work = new Set(rows.flatMap((row) => (row.work === null ? [] : [row.work])));
  if (isShown) return void seenWork.set(environmentId, work);
  if (cards.has(environmentId)) {
    leftWork.set(environmentId, seenWork.get(environmentId) ?? new Set());
    dropCard(environmentId);
  }
  const left = leftWork.get(environmentId);
  if ([...work].every((one) => left?.has(one) === true)) return;
  // What Apple gets to see later has no project in it, so the first card has none either.
  startCard(
    environmentId,
    makeCard(
      NAME,
      rows.map((row) => ({ ...row, project: null })),
      Date.now(),
    ),
  );
  if (cards.has(environmentId)) seenWork.set(environmentId, work);
}

let published = { text: "", at: 0 };

function fillWidget(rows: ReadonlyArray<CardThread>): void {
  const now = Date.now();
  const card = makeCard(NAME, rows, now);
  const text = JSON.stringify(card);
  if (text === published.text && now - published.at < WIDGET_AGAIN_AFTER_MS) return;
  published = { text, at: now };
  // The same shape; upstream's type only adds brands to the ids.
  const aggregate = card as unknown as Snapshot["aggregate"];
  void publishAgentActivityWidget({ kind: "snapshot", aggregate }).catch((error: unknown) => {
    published = { text: "", at: 0 };
    console.warn("[widget] could not be filled", error);
  });
}

/** Mounted once, with the first tab. @param macs those that may keep a card current */
export function useShowOutside(macs: ReadonlySet<EnvironmentId>): void {
  // Without the steps of a run: this stays mounted behind an open thread, and a card says only that work goes on.
  const threads = useNavigationThreadShells();
  const projects = useProjects();
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const now = useThreadListNow(threads);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- iOS draws the widget and the cards; this hands it what the threads say now.
  useEffect(() => {
    endUnwanted(macs);
    const onScreen = getAgentLiveActivities();
    // Out of reach is not the same as at rest: what was last known stays until it greys out.
    if (connected.length === 0) return;
    endStrays(onScreen);
    const rows = threads.flatMap((thread): ReadonlyArray<Row> => {
      const { environmentId } = thread;
      if (thread.archivedAt !== null || !connected.includes(environmentId)) return [];
      const project = projects.find(
        (one) => one.environmentId === environmentId && one.id === thread.projectId,
      );
      const facts = factsOf(thread, project?.title ?? null, now);
      const row = cardThread(facts, environmentId, thread.id);
      if (row === null) return [];
      // A plan may wait for days. It goes on a card that is there, and is no reason for one.
      const isPlan = facts.ask === "plan" && row.phase !== "running";
      const isOver = isPlan || row.phase === "completed" || row.phase === "failed";
      // Until a thread has its own name, it is called after the person's message.
      const title = thread.titleRegeneration == null ? row.title : "New thread";
      return [
        {
          ...row,
          title,
          work: isOver ? null : `${thread.id} ${thread.latestRun?.runId ?? facts.startedAt}`,
        },
      ];
    });
    fillWidget(rows);
    const alive = new Set(onScreen.map((one) => one.getId()));
    for (const environmentId of connected.filter((id) => macs.has(id))) {
      const shown = cards.get(environmentId);
      const own = rows.filter((row) => row.environmentId === environmentId);
      keepCard(environmentId, own, shown !== undefined && alive.has(shown.getId()));
    }
  }, [threads, projects, connected, macs, now]);
}
