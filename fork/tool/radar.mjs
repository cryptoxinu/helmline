// What other coding tools released lately, as a list of links for a person to read. Titles come from
// outside: they are shortened, stripped of markup and never read by a model here.
const DAY = 86_400_000;
const MOST_PER_SOURCE = 3;
const LONGEST_TITLE = 100;
const TIMEOUT = 20_000;

/** Plain words: no markup, no mention of a GitHub user, no control characters. */
export const plain = (text) =>
  text
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&(?:amp|lt|gt|quot|#\d+|#x[\da-f]+);/gi, " ")
    .replace(/[^\p{L}\p{N} .,:;'()+/-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LONGEST_TITLE);

const isUrlOf = (url, host) => URL.canParse(url) && new URL(url).host === host;

const tag = (item, name) =>
  item.match(new RegExp(`<${name}[^>]*>([^]*?)</${name}>`))?.[1].trim() ?? "";

/** @returns `[{ title, url, at }]` of an RSS feed */
export function readFeed(xml, feed) {
  const { host } = new URL(feed);
  return [...xml.matchAll(/<item\b[^>]*>([^]*?)<\/item>/g)]
    .map(([, item]) => ({
      title: plain(tag(item, "title")),
      url: tag(item, "link").replace(/<!\[CDATA\[|\]\]>/g, ""),
      at: Date.parse(tag(item, "pubDate")),
    }))
    .filter(({ url }) => isUrlOf(url, host));
}

/** @returns the finished releases of a GitHub project, without previews */
export const readReleases = (releases) =>
  releases
    .filter(({ draft, prerelease }) => !draft && !prerelease)
    .map((release) => ({
      title: plain(release.name || release.tag_name),
      url: release.html_url,
      at: Date.parse(release.published_at),
    }))
    .filter(({ url }) => isUrlOf(url, "github.com"));

async function read(source, { fetch, token }) {
  const url = source.feed ?? `https://api.github.com/repos/${source.github}/releases?per_page=60`;
  const headers = source.github && token ? { authorization: `Bearer ${token}` } : {};
  const answer = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  if (!answer.ok) throw new Error(`answered ${answer.status}`);
  return source.feed ? readFeed(await answer.text(), url) : readReleases(await answer.json());
}

/** @returns per source its news of the last `days`, or why it could not be read */
export const collect = (sources, { days, now, ...io }) =>
  Promise.all(
    sources.map(async (source) => {
      try {
        const found = await read(source, io);
        const news = found.filter(({ at }) => at > now - days * DAY && at <= now);
        return { name: source.name, news: news.toSorted((a, b) => b.at - a.at) };
      } catch (error) {
        return { name: source.name, news: [], problem: plain(String(error.message)) };
      }
    }),
  );

const day = (at) => new Date(at).toISOString().slice(0, 10);

/** @returns Markdown, or an empty text when nothing was released and every source answered */
export function digest(collected) {
  const sections = collected
    .filter(({ news, problem }) => news.length > 0 || problem)
    .map(({ name, news, problem }) => {
      const lines = news
        .slice(0, MOST_PER_SOURCE)
        .map(({ title, url, at }) => `- ${day(at)} [${title.replace(/[()]/g, " ")}](${url})`);
      const more = news.length - MOST_PER_SOURCE;
      if (more > 0) lines.push(`- and ${more} more`);
      if (problem) lines.push(`- could not be read: ${problem}`);
      return `### ${name}\n\n${lines.join("\n")}`;
    });
  if (sections.length === 0) return "";
  return `${sections.join("\n\n")}\n\nSomething worth having? Say so in a comment. Nothing is taken over by itself.\n`;
}
