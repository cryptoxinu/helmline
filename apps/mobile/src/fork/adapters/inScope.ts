// Whether something belongs to the Mac and the project that Home is showing.

interface Ref {
  readonly environmentId: string;
  readonly projectId: string;
}

export const refKey = (environmentId: string, projectId: string) => `${environmentId}:${projectId}`;

/** Null stands for all of them. */
export function isIn(mac: string | null, project: ReadonlyArray<Ref> | null) {
  const keys = new Set(project?.map((ref) => refKey(ref.environmentId, ref.projectId)));
  return ({ environmentId, projectId }: Ref): boolean =>
    (mac === null || environmentId === mac) &&
    (project === null || keys.has(refKey(environmentId, projectId)));
}
