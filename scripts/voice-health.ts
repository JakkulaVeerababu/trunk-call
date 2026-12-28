/**
 * Run inside the phone service's environment. Add --metrics for aggregate attempt counts for the past 24 hours.
 * GET only. Never print provider data, identifiers, secret values, URLs, or raw exceptions.
 * Exit 0 verified, 1 mismatch, 2 invalid configuration or usage, 3 required provider read failed.
 */
const API = "https://apps.sarvam.ai/api";
const FIELDS = [
  "VOICE_API_KEY",
  "VOICE_ORG",
  "VOICE_WORKSPACE",
  "VOICE_AGENT",
  "VOICE_AGENT_VERSION",
  "VOICE_CONNECTION",
  "VOICE_NUMBER",
  "PUBLIC_URL",
  "PHONE_SECRET",
] as const;
type ObjectMap = Record<string, unknown>;
const record = (value: unknown): value is ObjectMap => !!value && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,160}$/.test(value);
const version = (value: unknown) =>
  (typeof value === "string" || typeof value === "number") && /^[1-9]\d{0,8}$/.test(String(value));
const number = (value: unknown) =>
  typeof value === "string" && /^\+?\d{8,15}$/.test(value) ? value.replace(/^\+/, "") : "";
const incoming = (line: ObjectMap) =>
  line.status === "active" && (line.channel_direction === "inbound_outbound" || line.channel_direction === "inbound");

function summarize(items: ObjectMap[], live: string) {
  const attempts = items.filter(
    (item) =>
      (item.is_debug_call === false || item.is_debug_call === 0) &&
      version(item.app_version) &&
      String(item.app_version) === live,
  );
  const connected = attempts.filter((item) => item.connectivity_status === "connected");
  const times = connected
    .map((item) => item.average_agent_response_time_in_seconds)
    .filter((s): s is number => typeof s === "number" && s > 0 && s < 3600)
    .sort((a, b) => a - b);
  const percentile = (p: number) => (times.length ? Number(times[Math.ceil(p * times.length) - 1]!.toFixed(3)) : null);
  return {
    windowHours: 24,
    scanned: items.length,
    limitReached: items.length === 100,
    liveNonDebug: attempts.length,
    connected: connected.length,
    inbound: attempts.filter((item) => item.channel_direction === "inbound").length,
    outbound: attempts.filter((item) => item.channel_direction === "outbound").length,
    withLogIssues: attempts.filter((item) => item.has_log_issues === true || item.has_log_issues === 1).length,
    connectedCallAverages: { samples: times.length, medianSeconds: percentile(0.5), p95Seconds: percentile(0.95) },
  };
}

export async function voiceHealth(
  env: NodeJS.ProcessEnv,
  options: { get?: typeof fetch; metrics?: boolean; now?: number } = {},
) {
  const missing = FIELDS.filter((field) => !env[field]?.trim());
  const {
    VOICE_API_KEY: key = "",
    VOICE_ORG: org,
    VOICE_WORKSPACE: ws,
    VOICE_AGENT: app,
    VOICE_AGENT_VERSION: expected,
    VOICE_CONNECTION: connection,
    VOICE_NUMBER: phone,
    PUBLIC_URL: base = "",
    PHONE_SECRET: secret = "",
  } = env;
  const checks: Record<string, boolean> = {};
  let stage: "configuration" | "deployments" | "deployment" | "webhook" | "metrics" = "configuration";
  let httpStatus: number | undefined;
  let metrics: ReturnType<typeof summarize> | { unavailable: true; httpStatus?: number } | undefined;
  const end = (exitCode: number) => ({
    exitCode,
    stage,
    checks,
    ...(metrics ? { metrics } : {}),
    ...(missing.length ? { missing } : {}),
    ...(httpStatus ? { httpStatus } : {}),
  });
  if (missing.length) return end(2);
  checks.validIdentifiers = id(org) && id(ws) && id(app) && id(connection);
  checks.validVersion = version(expected);
  checks.validNumber = !!number(phone);
  checks.validLocalSecret = secret.trim().length >= 20;
  checks.validKeyFormat = /^[!-~]+$/.test(key);
  checks.validPublicUrl =
    URL.canParse(base) && new URL(base).protocol === "https:" && new URL(base).origin === base.replace(/\/$/, "");
  if (Object.values(checks).includes(false)) return end(2);
  const scope = "orgs/" + org + "/workspaces/" + ws;
  const deployments = API + "/app-authoring/v1/" + scope + "/deployments";
  const read = async (url: string) => {
    httpStatus = undefined;
    const response = await (options.get ?? fetch)(url, {
      method: "GET",
      redirect: "error",
      headers: { "x-api-key": key },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      httpStatus = response.status;
      throw Error();
    }
    const data: unknown = await response.json();
    if (!record(data)) throw Error();
    return data;
  };
  const list = async (url: string) => {
    const { items } = await read(url);
    if (!Array.isArray(items) || items.length > 100 || !items.every(record)) throw Error();
    return items as ObjectMap[];
  };

  try {
    stage = "deployments";
    const active = (await list(deployments + "?limit=100")).filter((item) => incoming(item) && item.app_id === app);
    const [listed] = active;
    checks.oneActiveLineForAgent = active.length === 1;
    if (!checks.oneActiveLineForAgent || !listed) return end(1);
    if (!id(listed.deployment_id)) return end(3);
    stage = "deployment";
    const line = await read(deployments + "/" + listed.deployment_id);
    checks.sameActiveDeployment =
      incoming(line) &&
      line.deployment_id === listed.deployment_id &&
      line.app_id === app &&
      line.channel_direction === listed.channel_direction;
    if (!checks.sameActiveDeployment) return end(1);
    checks.versionMatches =
      version(line.app_version) &&
      String(line.app_version) === expected &&
      (listed.app_version === undefined || (version(listed.app_version) && String(listed.app_version) === expected));
    const configs = line.connection_configs;
    const link = Array.isArray(configs) && configs.length === 1 && record(configs[0]) ? configs[0] : undefined;
    checks.connectionMatches = !!link && link.connection_id === connection;
    const numbers = link?.phone_numbers ?? listed.phone_numbers;
    const configured = link?.agent_phone_number ?? (Array.isArray(numbers) && numbers.length === 1 ? numbers[0] : null);
    checks.numberMatches = !!link && number(configured) === number(phone);
    const webhook = record(line.webhook_config) && line.webhook_config.webhook_id;
    checks.hasWebhook = id(webhook);
    if (id(webhook)) {
      stage = "webhook";
      const settings = await read(API + "/scheduling/v1/" + scope + "/webhooks/" + webhook);
      checks.endUrlMatches = settings.url === base.replace(/\/$/, "") + "/phone/ended";
      // Sarvam may mask this value. This confirms the header name, never that authentication succeeds.
      checks.secretHeaderPresent =
        record(settings.custom_headers) &&
        Object.keys(settings.custom_headers).some((name) => name.toLowerCase() === "x-phone-secret");
    }
    if (options.metrics && version(line.app_version)) {
      stage = "metrics";
      const now = options.now ?? Date.now();
      const query = new URLSearchParams({
        start_datetime: new Date(now - 86_400_000).toISOString(),
        end_datetime: new Date(now).toISOString(),
        limit: "100",
        sort_order: "desc",
      });
      try {
        const items = await list(API + "/analytics/v1/" + org + "/" + ws + "/" + app + "/attempts?" + query);
        metrics = summarize(items, String(line.app_version));
      } catch {
        metrics = { unavailable: true, ...(httpStatus ? { httpStatus } : {}) };
        httpStatus = undefined;
      }
    }
    return end(Object.values(checks).includes(false) ? 1 : 0);
  } catch {
    return end(3);
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--metrics")) {
    console.error("Usage: node scripts/voice-health.ts [--metrics]");
    process.exitCode = 2;
  } else {
    try {
      const report = await voiceHealth(process.env, { metrics: args.includes("--metrics") });
      console.log(JSON.stringify(report));
      process.exitCode = report.exitCode;
    } catch {
      console.error("Voice configuration check unavailable.");
      process.exitCode = 3;
    }
  }
}
