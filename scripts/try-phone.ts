/** Plays the part of the Voice Agent: npm run try:phone -- "<question>" [language] [address] */
const [words = "దొమ్మేరులో వంకాయ రేటు ఎంత?", language = "Telugu", base = `http://127.0.0.1:${process.env.PHONE_PORT ?? 8788}`] = process.argv.slice(2);
const id = `try-${Date.now()}`;
const began = Date.now();
const post = async (path: string, body: object) => {
  const response = await fetch(`${base.replace(/\/$/, "")}/phone/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-phone-secret": process.env.PHONE_SECRET ?? "" }, body: JSON.stringify({ interaction_id: id, ...body }), signal: AbortSignal.timeout(40_000) });
  if (!response.ok) throw new Error(`/phone/${path} answered ${response.status}`);
  return (await response.json()) as { say: string; status: string };
};
let reply = await post("turn", { caller: "", language, words });
for (;;) {
  console.log(`${((Date.now() - began) / 1000).toFixed(1).padStart(5)}s ${reply.status.padEnd(9)} ${reply.say}`);
  if (reply.status !== "working" || Date.now() - began > 90_000) break;
  reply = await post("wait", {});
}
await post("ended", { duration: Math.round((Date.now() - began) / 1000), interaction_transcript: [{ role: "user" }] });
