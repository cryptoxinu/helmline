// Everything that turns upstream's tree into our base. The rule kinds are described in README.md.
import * as accent from "./accent.mjs";
import { edits as accountEdits } from "./accounts.mjs";
import { edits as handoffEdits } from "./handoff.mjs";
import { edits as openWorkEdits } from "./openWork.mjs";
import { edits as restartEdits } from "./restart.mjs";
import * as artwork from "./artwork.mjs";
import { edits as childrenEdits } from "./children.mjs";
import { edits as connectionEdits } from "./connection.mjs";
import { edits as crewEdits } from "./crew.mjs";
import { edits as defaultEdits } from "./defaults.mjs";
import * as egress from "./egress.mjs";
import * as guide from "./guide.mjs";
import { drops as installerDrops, edits as hostedEdits } from "./hosted.mjs";
import { edits as identityEdits } from "./identity-edits.mjs";
import { edits as testEdits } from "./identity-tests.mjs";
import * as identity from "./identity.mjs";
import { namesFrom } from "./names.mjs";
import { edits as internetEdits } from "./internet.mjs";
import { edits as phoneEdits } from "./phone.mjs";
import { edits as planEdits } from "./plan.mjs";
import { drops as privacyDrops, edits as privacyEdits } from "./privacy.mjs";
import { edits as serverEdits } from "./server.mjs";
import * as structure from "./structure.mjs";

const CATALOGS = ["web", "mobile", "desktop"].map((app) => `apps/${app}/src/i18n/translations`);

/** The edits by rule file, in the order they run. `fork/gates/budget.json` says what each file is for. */
export const editsByFile = (names) => ({
  structure: structure.edits,
  guide: guide.edits,
  egress: egress.edits(names),
  privacy: privacyEdits(names),
  hosted: hostedEdits(names),
  phone: phoneEdits(names),
  server: serverEdits,
  internet: internetEdits,
  defaults: defaultEdits,
  crew: crewEdits,
  children: childrenEdits,
  accounts: accountEdits,
  handoff: handoffEdits,
  openWork: openWorkEdits,
  restart: restartEdits,
  connection: connectionEdits,
  plan: planEdits,
  accent: accent.edits,
  "identity-edits": identityEdits(names),
  "identity-tests": testEdits(names),
});

export default function rules(values) {
  const names = namesFrom(values);
  return {
    edits: Object.values(editsByFile(names)).flat(),
    jsonSet: structure.jsonSet(names),
    relocate: structure.relocate(names),
    prune: [...structure.prune, ...guide.prune],
    literals: [...guide.literals(names), ...identity.literals(names), ...accent.literals],
    scope: identity.scope,
    catalogs: CATALOGS,
    joins: ["Deregister it in"],
    drops: [...privacyDrops, ...installerDrops],
    replace: artwork.replace,
    limits: [
      {
        id: "settings-description",
        files: ["apps/*/src/**/*.tsx"],
        find: /<SettingsRow[^>]*?\bdescription="([^"]*)"/g,
        max: 200,
      },
    ],
  };
}
