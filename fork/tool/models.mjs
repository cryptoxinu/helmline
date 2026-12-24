// The list of models that running apps read from this repository. Upstream keeps it in the open; we
// take it over as data. The app checks its form once more and keeps its own list when it is wrong.
export const LIST = "models/models.json";
const SOURCE =
  "https://raw.githubusercontent.com/pingdotgg/t3code/main/apps/server/src/provider/model-manifest.json";
const KNOWN = ["version", "updatedAt", "compatibility", "currentModels", "providers"];
const LONGEST = 500_000;
const TIMEOUT = 20_000;

/** @returns the date of the list when it is newer than ours, or undefined */
export function newer(text, ours) {
  if (text.length > LONGEST) throw new Error("the list of models is far longer than expected");
  const list = JSON.parse(text);
  const strange = Object.keys(list).filter((key) => !KNOWN.includes(key));
  if (list.version !== 1 || strange.length > 0)
    throw new Error(`the list of models has another form: ${[list.version, ...strange].join(" ")}`);
  const providers = Object.values(list.providers ?? {});
  if (!providers.some(({ models }) => models?.length > 0)) throw new Error("no models in the list");
  const at = Date.parse(list.updatedAt);
  if (Number.isNaN(at)) throw new Error("the list of models has no date");
  return at > Date.parse(ours?.updatedAt ?? 0) ? list.updatedAt : undefined;
}

/** @returns the newer list as upstream wrote it, which is how the formatter wants it */
export async function latest(ours, { fetch }) {
  const answer = await fetch(SOURCE, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!answer.ok) throw new Error(`the list of models: answered ${answer.status}`);
  const text = await answer.text();
  const date = newer(text, ours);
  return date && { date, text };
}
