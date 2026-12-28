/**
 * Finds everything the server needs to ring people, from three values: the Voice Agents key, the organisation and the workspace.
 * Reads them from its input, one on each line, and prints settings for .env. It never places a call.
 */
const APPS = "https://apps.sarvam.ai/api";
// biome-ignore lint/suspicious/noExplicitAny: Sarvam's answer. Every value that is used gets checked below.
type Json = Record<string, any>;

export async function lineSettings(
  key: string,
  org: string,
  workspace: string,
  get = fetch,
): Promise<Record<string, string>> {
  const scope = `orgs/${encodeURIComponent(org)}/workspaces/${encodeURIComponent(workspace)}`;
  const read = async (path: string): Promise<Json> => {
    const response = await get(`${APPS}/app-authoring/v1/${scope}/deployments${path}`, {
      headers: { "x-api-key": key },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return (await response.json()) as Json;
    if (response.status === 401)
      throw new Error("Sarvam did not accept the key. Copy it again from Voice Agents, Settings, API Key.");
    throw new Error(`Sarvam answered ${response.status}. Check the organisation and workspace.`);
  };
  const { items = [] } = await read("?limit=100");
  const answering = (items as Json[]).filter(
    (item) => ["inbound", "inbound_outbound"].includes(item.channel_direction) && item.status === "active",
  );
  if (answering.length !== 1)
    throw new Error(`Expected one active line that answers calls, and found ${answering.length}.`);
  const line = await read(`/${encodeURIComponent(answering[0]!.deployment_id)}`);
  if (
    line.status !== "active" ||
    line.channel_direction !== answering[0]!.channel_direction ||
    line.deployment_id !== answering[0]!.deployment_id ||
    !/^[1-9]\d{0,8}$/.test(String(line.app_version)) ||
    line.connection_configs?.length !== 1
  )
    throw new Error("The deployment must have one active inbound connection and a published version.");
  const connection: Json = line.connection_configs?.[0] ?? {};
  const number = connection.agent_phone_number ?? connection.phone_numbers?.[0] ?? answering[0]!.phone_numbers?.[0];
  if (!connection.connection_id || !number || !line.app_id || !line.app_version)
    throw new Error("The line has no phone number or agent yet.");

  // An empty request is refused before anything is dialled, so it shows safely that this key may place calls.
  const probe = await get(`${APPS}/outbounds/v1/${scope}/outbounds`, {
    method: "POST",
    headers: { "x-api-key": key, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(20_000),
  });
  if (probe.status !== 422)
    throw new Error(`This key may read the line but not place calls (answer: ${probe.status}).`);

  const settings: Record<string, string> = {
    VOICE_ORG: org,
    VOICE_WORKSPACE: workspace,
    VOICE_AGENT: line.app_id,
    VOICE_AGENT_VERSION: String(line.app_version),
    VOICE_CONNECTION: connection.connection_id,
    VOICE_NUMBER: number,
    VOICE_API_KEY: key,
  };
  for (const [name, value] of Object.entries(settings))
    if (!/^[\w.+:@/=-]+$/.test(value)) throw new Error(`${name} has letters that cannot be right.`);
  return settings;
}

if (import.meta.main) {
  let input = "";
  for await (const part of process.stdin) input += part;
  const [key = "", org = "", workspace = ""] = input.split("\n").map((line) => line.trim());
  try {
    for (const [name, value] of Object.entries(await lineSettings(key, org, workspace)))
      console.log(`${name}=${value}`);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
