import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Budget } from "../src/budget.ts";
import { searchWeb } from "../src/sarvam/scout.ts";

test("two programs share one daily limit, and a new day starts at zero", async () => {
  const path = await mkdtemp(join(tmpdir(), "spend-"));
  const folder = pathToFileURL(`${path}/`);
  let day = "2026-12-25";
  const make = () => new Budget({ folder, limit: 10, today: () => day });
  const [server, script] = [make(), make()];
  server.add("Bulbul", 6);
  assert.equal(script.reached(), false);
  script.add("Token Factory", 4.5);
  script.add("Token Factory", Number.NaN);
  assert.equal(Math.round(server.spent() * 10), 105);
  assert.equal(server.reached(), true);
  day = "2026-12-26";
  assert.equal(server.reached(), false);
  await rm(path, { recursive: true });
});

test("a limit of 0 means no limit", () => {
  const free = new Budget({ limit: 0 });
  free.add("Bulbul", 5000);
  assert.equal(free.reached(), false);
});

test("the same web search is paid for once, and an empty one is tried again", async () => {
  let paid = 0;
  const found = async () => (paid++, [{ url: "https://example.org/", title: "", shows: "" }]);
  await searchWeb("Hospital near  Kovvur", found);
  assert.equal((await searchWeb("hospital near kovvur", found)).length, 1);
  assert.equal(paid, 1);
  let empty = 0;
  const nothing = async () => (empty++, []);
  await searchWeb("nothing here", nothing);
  await searchWeb("nothing here", nothing);
  assert.equal(empty, 2);
});
