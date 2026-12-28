import type { Lead } from "../sarvam/scout.ts";

/** Asks Wikipedia's own search service for the article about a subject. Only the subject is sent. */
export async function findArticle(
  topic: string,
  signal?: AbortSignal,
  get: typeof fetch = fetch,
): Promise<Lead | null> {
  const words = topic.trim().slice(0, 100);
  if (words.length < 3) return null;
  const ask = new URL("https://en.wikipedia.org/w/api.php");
  ask.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: words,
    gsrlimit: "3",
    prop: "pageprops",
    ppprop: "disambiguation",
    format: "json",
  }).toString();
  const limit = AbortSignal.timeout(4000);
  const response = await get(ask, {
    headers: { "user-agent": "trunk-call/0.1" },
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  if (!response.ok) return null;
  const { query } = (await response.json()) as {
    query?: { pages?: Record<string, { title?: string; index?: number; pageprops?: { disambiguation?: string } }> };
  };
  // A page that only lists everything with that name answers nothing.
  const title = Object.values(query?.pages ?? {})
    .filter((page) => page.pageprops?.disambiguation === undefined)
    .toSorted((a, b) => (a.index ?? 9) - (b.index ?? 9))[0]?.title;
  return title
    ? {
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
        title: `${title} - Wikipedia`,
        shows: `The encyclopedia article found for "${words}"`,
      }
    : null;
}
