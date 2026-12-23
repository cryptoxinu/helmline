// Every name a rule may write, derived once from `fork/identity.json`.
export function namesFrom(identity) {
  const { cli, bundleId, domain, repo, defaultPort } = identity;
  return {
    ...identity,
    ports: { server: defaultPort, devServer: defaultPort + 1000, devWeb: defaultPort + 1960 },
    owner: repo.split("/")[0],
    envPrefix: `${cli.toUpperCase().replaceAll("-", "_")}_`,
    bundlePath: bundleId.replaceAll(".", "/"),
    botEmail: `noreply@${domain}`,
    updatesUrl: `https://updates.${domain}`,
    // Shapes the app expects, with values that belong to nobody. Real ones come from the
    // environment at build time.
    appleTeam: "TEAMID0000",
    expoProject: "00000000-0000-0000-0000-000000000000",
  };
}
