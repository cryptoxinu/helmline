// What upstream has written since the release we are on, held against what we built ourselves: which of
// our rules and patches would stop the next release, and which of its changes reach a feature of ours.
// It decides nothing: `docs/fork/UPDATES.md` says how to judge the list. Subjects come from outside.
import { globToRegExp } from "./transform/paths.mjs";
import { plain } from "./radar.mjs";

const MOST_PER_FEATURE = 12;
const HASH = 11;
const UNIT = "\x1f";
const RECORD = "\x1e";
/** Tests, texts and the release's own number say nothing about behaviour. */
const NO_BEHAVIOUR = /\.(?:test|story|testkit)\.[jt]sx?$|\/translations\/|\.md$/;

/** @returns `[{ hash, subject, files }]`, newest first */
export function commitsBetween(upstream, from, to) {
  const format = `--format=${RECORD}%H${UNIT}%s${UNIT}`;
  const log = upstream.text(["log", "--no-merges", "--name-only", format, `${from}..${to}`]);
  return log
    .split(RECORD)
    .slice(1)
    .map((record) => {
      const [hash, subject, files] = record.split(UNIT);
      return {
        hash: hash.slice(0, HASH),
        subject: plain(subject.replace(/ \(#\d+\)$/, "")),
        files: files.split("\n").filter((file) => file && !NO_BEHAVIOUR.test(file)),
      };
    });
}

/**
 * A commit is near a feature when it changes a file that the feature watches or says one of its words.
 * @returns the features with their `commits`, and in `gone` the watches that match nothing any more
 */
export function nearOurs(features, { commits, files }) {
  return features.map((feature) => {
    const watches = feature.watch.map((glob) => ({ glob, matches: globToRegExp(glob) }));
    const words = new RegExp(feature.words, "i");
    const isWatched = (file) => watches.some(({ matches }) => matches.test(file));
    const isNear = ({ subject, files: changed }) => words.test(subject) || changed.some(isWatched);
    return {
      ...feature,
      commits: commits.filter((commit) => commit.files.length > 0 && isNear(commit)),
      gone: watches.filter(({ matches }) => !files.some((f) => matches.test(f))).map((w) => w.glob),
    };
  });
}

const list = (items) => items.map((item) => `- ${item}`).join("\n");

function section({ name, does, dropWhen, commits, gone }) {
  const shown = commits.slice(0, MOST_PER_FEATURE).map((c) => `${c.subject} \`${c.hash}\``);
  const more = commits.length - shown.length;
  if (more > 0) shown.push(`and ${more} more`);
  for (const glob of gone) shown.push(`gone or moved: \`${glob}\``);
  return `### ${name}\n\nOurs: ${does}\nWe drop it when: ${dropWhen}\n\n${list(shown)}`;
}

/**
 * @param stops, arrived what `fit` in `git/candidate.mjs` found
 * @returns Markdown for a person or an agent
 */
export function report({ from, to, commits, near, stops, arrived }) {
  const touched = near.filter((feature) => feature.commits.length + feature.gone.length > 0);
  const quiet = near.filter((feature) => !touched.includes(feature)).map(({ name }) => name);
  const fits = stops.length === 0;
  return [
    `${commits.length} changes upstream since ${from} (up to ${to.slice(0, HASH)}).`,
    `## ${fits ? "Our rules and patches fit" : `${stops.length} places need a repair`}`,
    ...(fits ? [] : [list(stops.map((stop) => `\`${stop.replaceAll("`", "'")}\``))]),
    ...(arrived.length > 0
      ? [
          `Fixes we took early that have arrived; delete them from fork/taken: ${arrived.join(", ")}.`,
        ]
      : []),
    "## Theirs or ours",
    ...touched.map(section),
    ...(quiet.length > 0 ? [`Nothing near: ${quiet.join(", ")}.`] : []),
    "How to judge these: docs/fork/UPDATES.md. Nothing is taken over by itself.\n",
  ].join("\n\n");
}
