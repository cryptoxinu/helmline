// Addresses on upstream's website, each sent to the page of ours that does the same job. They run
// before the domain rule in `identity.mjs`, which takes care of what is left.
const site = (path) => new RegExp(`https://t3\\.codes/${path}`, "g");

export const links = (n) => {
  const page = `https://github.com/${n.repo}`;
  const raw = `https://raw.githubusercontent.com/${n.repo}/main`;
  return [
    {
      id: "link-install",
      find: site("(install\\.(?:sh|ps1))"),
      to: `${raw}/scripts/$1`,
      min: 14,
    },
    {
      id: "link-download",
      find: site("download(?:\\?channel=nightly)?"),
      to: `${page}/releases`,
      min: 5,
    },
    { id: "link-phone", find: site("mobile"), to: page, min: 1 },
    {
      id: "link-privacy",
      find: site("privacy-policy"),
      to: `${page}/blob/main/docs/fork/PRIVACY.md`,
      min: 2,
    },
    {
      id: "link-terms",
      find: site("(?:terms-of-service|legal)(?:#\\w+)?"),
      to: `${page}/blob/main/LICENSE`,
      min: 4,
    },
    { id: "link-security", find: site("security-policy"), to: `${page}/security`, min: 1 },
    {
      id: "link-guide",
      find: site("docs/(custom-frontends)"),
      to: `${page}/blob/main/docs/user/$1.md`,
      min: 1,
    },
  ];
};
