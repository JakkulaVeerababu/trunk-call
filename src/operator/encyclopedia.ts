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
    list: "search",
    srsearch: words,
    srlimit: "1",
    srprop: "",
    format: "json",
  }).toString();
  const limit = AbortSignal.timeout(4000);
  const response = await get(ask, {
    headers: { "user-agent": "trunk-call/0.1" },
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  if (!response.ok) return null;
  const { query } = (await response.json()) as { query?: { search?: { title?: string }[] } };
  const title = query?.search?.[0]?.title;
  return title
    ? {
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
        title: `${title} - Wikipedia`,
        shows: `The encyclopedia article found for "${words}"`,
      }
    : null;
}
