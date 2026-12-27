// Which project and which Mac Home is showing, on top of upstream's saved choice.
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import { useMemo } from "react";

import { buildHomeProjectScopes, findHomeProjectScope } from "../../features/home/homeThreadList";
import { isIn, refKey } from "./inScope";
import type { HomeProps, Thread } from "./threads";

interface Choice {
  readonly key: string;
  readonly title: string;
  readonly chosen: boolean;
  readonly choose: () => void;
}

export interface HomeScope {
  readonly projects: ReadonlyArray<Choice>;
  /** Empty with a single Mac: there is nothing to choose. */
  readonly macs: ReadonlyArray<Choice>;
  /** What the button says: the choice, or that there is none. */
  readonly label: string;
  readonly threads: ReadonlyArray<Thread>;
  readonly unsent: HomeProps["pendingTasks"];
  readonly projectTitle: (thread: Thread) => string | null;
}

export function useHomeScope(home: HomeProps): HomeScope {
  const { projects, projectGroupingMode, selectedEnvironmentId, selectedProjectKey } = home;
  const scopes = useMemo(
    () =>
      buildHomeProjectScopes({
        projects,
        environmentId: selectedEnvironmentId,
        projectGroupingMode,
      }),
    [projects, selectedEnvironmentId, projectGroupingMode],
  );
  const pickable = pickableProjectGroups(scopes);
  const project = findHomeProjectScope(pickable, selectedProjectKey);
  const mac = home.environments.find((one) => one.environmentId === selectedEnvironmentId);
  const isShown = isIn(mac?.environmentId ?? null, project?.projectRefs ?? null);
  const titles = new Map(
    scopes.flatMap((scope) =>
      scope.projectRefs.map(
        (ref) => [refKey(ref.environmentId, ref.projectId), scope.title] as const,
      ),
    ),
  );
  return {
    projects: pickable.map((scope) => ({
      key: scope.key,
      title: scope.title,
      chosen: scope.key === project?.key,
      choose: () => home.onProjectChange(scope.key),
    })),
    macs:
      home.environments.length < 2
        ? []
        : home.environments.map((one) => ({
            key: one.environmentId,
            title: one.label,
            chosen: one.environmentId === selectedEnvironmentId,
            choose: () => home.onEnvironmentChange(one.environmentId),
          })),
    label: project?.title ?? mac?.label ?? "All projects",
    threads: home.threads.filter((thread) => thread.archivedAt === null && isShown(thread)),
    unsent: home.pendingTasks.filter(isShown),
    projectTitle: (thread) => titles.get(refKey(thread.environmentId, thread.projectId)) ?? null,
  };
}
