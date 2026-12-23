// Everything that turns upstream's tree into our base. The rule kinds are described in README.md.
import * as artwork from "./artwork.mjs";
import * as egress from "./egress.mjs";
import { edits as identityEdits } from "./identity-edits.mjs";
import { edits as testEdits } from "./identity-tests.mjs";
import * as identity from "./identity.mjs";
import { namesFrom } from "./names.mjs";
import { edits as phoneEdits } from "./phone.mjs";
import { drops, edits as privacyEdits } from "./privacy.mjs";
import * as structure from "./structure.mjs";

const CATALOGS = ["web", "mobile", "desktop"].map((app) => `apps/${app}/src/i18n/translations`);

export default function rules(values) {
  const names = namesFrom(values);
  return {
    edits: [
      ...structure.edits,
      ...egress.edits(names),
      ...privacyEdits(names),
      ...phoneEdits(names),
      ...identityEdits(names),
      ...testEdits(names),
    ],
    jsonSet: structure.jsonSet(names),
    relocate: structure.relocate(names),
    prune: structure.prune,
    literals: identity.literals(names),
    scope: identity.scope,
    catalogs: CATALOGS,
    joins: ["Deregister it in"],
    drops,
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
