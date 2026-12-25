import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, callerAgreed, type Judge } from "../src/operator/gate.ts";
import type { Observation, PageElement } from "../src/operator/browser.ts";
import { isAllowedUrl } from "../src/operator/sites.ts";

const scores = (values: Record<string, number>): Judge => (async () => values) as unknown as Judge;
const broken = (async () => { throw new Error("offline"); }) as unknown as Judge;
const element = (role: string, label: string, extra: Partial<PageElement> = {}): PageElement => ({ ref: 1, role, label, ...extra });
const page: Observation = { url: "https://example.gov.in/", title: "Example", elements: [], text: "", screenshot: "" };

test("off-limits fields are blocked and never reach a model", async () => {
  for (const forbidden of ["password", "otp", "captcha", "payment", "identity"] as const) {
    const verdict = await assess({ kind: "type", element: element("textbox", "x", { forbidden }), text: "1", submit: true }, page, "g", (async () => assert.fail("asked a model")) as unknown as Judge);
    assert.equal(verdict.decision, "block");
  }
});
test("a lookup goes ahead", async () => {
  assert.equal((await assess({ kind: "click", element: element("button", "Search") }, page, "g", scores({ commits: 0.05, reveals: 0.02 }))).decision, "allow");
});
test("anything with a real effect needs the caller", async () => {
  assert.equal((await assess({ kind: "click", element: element("button", "Apply now") }, page, "g", scores({ commits: 0.9, reveals: 0.1 }))).decision, "ask");
  assert.match((await assess({ kind: "click", element: element("button", "Continue") }, page, "g", scores({ commits: 0.1, reveals: 0.8 }))).reason, /personal details/);
});
test("when Prism is down, doubt means ask", async () => {
  assert.equal((await assess({ kind: "click", element: element("button", "Register") }, page, "g", broken)).decision, "ask");
  assert.equal((await assess({ kind: "click", element: element("button", "Search") }, page, "g", broken)).decision, "allow");
});
test("only a clear yes counts as agreement", async () => {
  assert.equal((await callerAgreed("Go ahead?", "haan", scores({ agreed: 0.95 }))).agreed, true);
  assert.equal((await callerAgreed("Go ahead?", "wait", scores({ agreed: 0.55 }))).agreed, false);
});
test("only public sites on the list can be opened", () => {
  for (const url of ["https://fcainfoweb.nic.in/x", "https://etrain.info/in", "https://city.imd.gov.in/a"]) assert.equal(isAllowedUrl(url), true, url);
  for (const url of ["http://fcainfoweb.nic.in/", "https://evil.com/", "https://fcainfoweb.nic.in.evil.com/", "https://evilgov.in/", "https://user:pw@etrain.info/", "https://etrain.info:8443/", "file:///etc/passwd", "javascript:alert(1)", "https://169.254.169.254/", "nonsense"]) assert.equal(isAllowedUrl(url), false, url);
});
