import assert from "node:assert/strict";
import { test } from "node:test";
import { voiceHealth } from "../scripts/voice-health.ts";

const env = {
  VOICE_ORG: "company",
  VOICE_WORKSPACE: "private-workspace",
  VOICE_AGENT: "voice-agent",
  VOICE_AGENT_VERSION: "4",
  VOICE_CONNECTION: "conn",
  VOICE_NUMBER: "+918000000000",
  PUBLIC_URL: "https://phone.example",
  VOICE_API_KEY: "fake-private-provider-key",
  PHONE_SECRET: "test-generated-local-secret-1234",
};
const listed = {
  deployment_id: "dpl",
  app_id: env.VOICE_AGENT,
  channel_direction: "inbound_outbound",
  status: "active",
};
const live = {
  ...listed,
  app_version: 4,
  connection_configs: [{ connection_id: "conn", agent_phone_number: env.VOICE_NUMBER }],
  webhook_config: { webhook_id: "hook" },
};
const hook = { url: env.PUBLIC_URL + "/phone/ended", custom_headers: { "X-Phone-Secret": "*****" } };
function simulate(rows: unknown[]) {
  let calls = 0;
  const get: typeof fetch = async (url, options) => {
    assert.equal(options?.method, "GET");
    assert.equal(options.redirect, "error");
    assert.ok(String(url).startsWith("https://apps.sarvam.ai/api/"));
    const row = rows[calls++];
    if (row instanceof Error) throw row;
    return row instanceof Response ? row : Response.json(row);
  };
  return { get, total: () => calls };
}
test("active two-way voice connection and redacted current-version metrics", async () => {
  const sample = {
    user_contact: env.VOICE_NUMBER,
    app_version: 4,
    connectivity_status: "connected",
    channel_direction: "inbound",
    is_debug_call: 0,
    average_agent_response_time_in_seconds: 1.2,
  };
  const api = simulate([
    { items: [listed] },
    live,
    hook,
    {
      items: [
        sample,
        { ...sample, is_debug_call: 1 },
        { ...sample, app_version: 2 },
        { ...sample, is_debug_call: false, has_log_issues: 1, average_agent_response_time_in_seconds: 2.6 },
      ],
    },
  ]);
  const out = await voiceHealth(env, { get: api.get, metrics: true });
  assert.equal(out.exitCode, 0);
  assert.equal(api.total(), 4);
  assert.ok("metrics" in out && out.metrics && "liveNonDebug" in out.metrics);
  assert.equal(out.metrics.liveNonDebug, 2);
  assert.equal(out.metrics.withLogIssues, 1);
  assert.equal(out.metrics.connectedCallAverages.p95Seconds, 2.6);
  for (const value of [env.VOICE_NUMBER, env.VOICE_WORKSPACE, env.PUBLIC_URL, env.PHONE_SECRET, env.VOICE_API_KEY])
    assert.ok(!JSON.stringify(out).includes(value));
});
test("preflight refuses stale lines, secret headers, missing versions and provider failures without leaking values", async () => {
  for (const rows of [
    [{ items: [{ ...listed, status: "failed" }] }],
    [{ items: [listed, listed] }],
    [{ items: [listed] }, { ...live, app_version: 3 }, hook],
    [{ items: [listed] }, live, { ...hook, custom_headers: {} }],
    [{ items: [listed] }, live, { ...hook, url: "https://wrong.example/phone/ended" }],
  ]) {
    assert.equal((await voiceHealth(env, simulate(rows))).exitCode, 1);
  }
  const api = simulate([]);
  assert.equal((await voiceHealth({ ...env, VOICE_AGENT_VERSION: "" }, api)).exitCode, 2);
  assert.equal(api.total(), 0);
  const failure = await voiceHealth(env, simulate([new Error(env.VOICE_API_KEY)]));
  assert.equal(failure.exitCode, 3);
  assert.ok(!JSON.stringify(failure).includes(env.VOICE_API_KEY));
});
