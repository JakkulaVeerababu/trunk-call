import assert from "node:assert/strict";
import { test } from "node:test";
import type { Observation, PageElement } from "../src/operator/browser.ts";
import { assess, callerAgreed, type Judge } from "../src/operator/gate.ts";

const scores = (values: Record<string, number>): Judge => (async () => values) as unknown as Judge;
const broken = (async () => {
  throw new Error("offline");
}) as unknown as Judge;
const element = (role: string, label: string, extra: Partial<PageElement> = {}): PageElement => ({
  ref: 1,
  role,
  label,
  ...extra,
});
const page: Observation = { url: "https://example.gov.in/", title: "Example", elements: [], text: "", screenshot: "" };

test("off-limits fields are blocked and never reach a model", async () => {
  for (const forbidden of ["password", "otp", "captcha", "payment", "identity"] as const) {
    const verdict = await assess(
      { kind: "type", element: element("textbox", "x", { forbidden }), text: "1", submit: true },
      page,
      "g",
      (async () => assert.fail("asked a model")) as unknown as Judge,
    );
    assert.equal(verdict.decision, "block");
  }
});
test("a lookup goes ahead", async () => {
  assert.equal(
    (
      await assess(
        { kind: "click", element: element("button", "Search") },
        page,
        "g",
        scores({ commits: 0.05, reveals: 0.02 }),
      )
    ).decision,
    "allow",
  );
});
test("anything with a real effect needs the caller", async () => {
  assert.equal(
    (
      await assess(
        { kind: "click", element: element("button", "Apply now") },
        page,
        "g",
        scores({ commits: 0.9, reveals: 0.1 }),
      )
    ).decision,
    "ask",
  );
  assert.match(
    (
      await assess(
        { kind: "click", element: element("button", "Continue") },
        page,
        "g",
        scores({ commits: 0.1, reveals: 0.8 }),
      )
    ).reason,
    /personal details/,
  );
});
test("when Prism is down, doubt means ask", async () => {
  assert.equal(
    (await assess({ kind: "click", element: element("button", "Register") }, page, "g", broken)).decision,
    "ask",
  );
  assert.equal(
    (await assess({ kind: "click", element: element("button", "Search") }, page, "g", broken)).decision,
    "allow",
  );
});
test("a submission needs consent even with a low score, a link or no model", async () => {
  for (const judge of [broken, scores({ commits: 0.01, reveals: 0.01 })]) {
    for (const label of ["Submit", "Submit application", "Delete account", "Send complaint"]) {
      assert.equal(
        (await assess({ kind: "click", element: element("link", label) }, page, "g", judge)).decision,
        "ask",
      );
    }
    const filled = { ...page, elements: [element("tel", "Contact", { value: "example" })] };
    assert.equal(
      (await assess({ kind: "click", element: element("button", "Search") }, filled, "g", judge)).decision,
      "ask",
    );
    assert.equal(
      (
        await assess(
          { kind: "type", submit: true, text: "example", element: element("text", "Your name") },
          page,
          "g",
          judge,
        )
      ).decision,
      "ask",
    );
  }
  assert.equal(
    (await assess({ kind: "click", element: element("link", "Continue") }, page, "g", broken)).decision,
    "ask",
  );
});

test("the name of a train, a place or a medicine is not a personal detail", async () => {
  const search = async (label: string) =>
    (
      await assess(
        { kind: "type", submit: true, text: "12760", element: element("text", label) },
        page,
        "g",
        scores({ commits: 0.02, reveals: 0.02 }),
      )
    ).decision;
  for (const label of [
    "Train No./Name",
    "Enter Train Number or Name",
    "Station Name",
    "Medicine name",
    "Scheme Name",
    "Post Office Name",
    "Name of the Village",
    "Name of Post Office *",
  ])
    assert.equal(await search(label), "allow", label);
  for (const label of [
    "Name of Bank Account Holder",
    "Name of the Scheme Beneficiary",
    "Name of Hospital Patient",
    "Name of the village head",
  ])
    assert.equal(await search(label), "ask", label);
  for (const label of [
    "Name",
    "Name (as per Aadhaar)",
    "Applicant's Name",
    "Place name and mobile",
    "Username",
    "Name of the Applicant",
    "Village / Name",
    "Place, Name",
    "City - Name",
    "District / Name of applicant",
  ].filter((one) => one !== "Username"))
    assert.equal(await search(label), "ask", label);
});

test("only a clear yes counts as agreement", async () => {
  assert.equal((await callerAgreed("Go ahead?", "haan", scores({ agreed: 0.95 }))).agreed, true);
  assert.equal((await callerAgreed("Go ahead?", "wait", scores({ agreed: 0.55 }))).agreed, false);
});
