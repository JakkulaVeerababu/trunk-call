import assert from "node:assert/strict";
import { test } from "node:test";
import { findSite, placeName, sourceOf } from "../src/operator/sites.ts";
import {
  cleanAddress,
  isPrivateAddress,
  isPublicHost,
  isWebAddress,
  mixed,
  siteOf,
  turnedAway,
  turnsRobotsAway,
  wasTurnedAway,
} from "../src/operator/web.ts";

test("any secure public website may be opened", () => {
  for (const url of [
    "https://etrain.info/in",
    "https://villageinfo.in/andhra-pradesh/",
    "https://www.tirumala.org/",
    "https://fcainfoweb.nic.in/x",
  ])
    assert.equal(isWebAddress(url), true, url);
});
test("private networks, odd addresses and unsuitable sites may not", () => {
  for (const url of [
    "http://etrain.info/",
    "https://user:pw@etrain.info/",
    "https://etrain.info:8443/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "data:text/html,x",
    "https://169.254.169.254/latest/meta-data",
    "https://127.0.0.1/",
    "https://2130706433/",
    "https://0x7f.1/",
    "https://[::1]/",
    "https://localhost/",
    "https://router.local/",
    "https://db.internal/",
    "https://intranet/",
    "https://lucky.casino/",
    "nonsense",
  ])
    assert.equal(isWebAddress(url), false, url);
});
test("knows private addresses in every form", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "nonsense",
  ])
    assert.equal(isPrivateAddress(address), true, address);
  for (const address of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"])
    assert.equal(isPrivateAddress(address), false, address);
});
test("a name that leads to a private machine is refused", async () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]", "printer.lan", "intranet"])
    assert.equal(await isPublicHost(host), false, host);
});
test("tidies the address the model wrote", () => {
  assert.equal(cleanAddress("villageinfo.in/telangana"), "https://villageinfo.in/telangana");
  assert.equal(cleanAddress("http://etrain.info/in"), "https://etrain.info/in");
  assert.equal(cleanAddress("http://192.168.0.1/admin"), null);
  assert.equal(cleanAddress("javascript:alert(1)"), null);
});
test("notices when a site turns robots away, but not a long page that mentions it", () => {
  for (const text of [
    "403 Forbidden nginx",
    "Forbidden",
    "Confirm you're not a robot",
    "Access Denied You don't have permission",
  ])
    assert.equal(turnsRobotsAway(text), true, text);
  assert.equal(turnsRobotsAway("Tomato ₹29 a kilo"), false);
  assert.equal(turnsRobotsAway(`${"Market news. ".repeat(100)} enter the captcha to log in`), false);
});
test("says whose website an answer came from", () => {
  assert.deepEqual(sourceOf("https://fcainfoweb.nic.in/"), {
    name: "Department of Consumer Affairs",
    listed: true,
    official: true,
  });
  assert.deepEqual(sourceOf("https://www.example-news.com/a"), {
    name: "example-news.com",
    listed: false,
    official: null,
  });
  assert.notEqual(sourceOf("https://fakegov.in/").official, true);
  assert.equal(sourceOf("about:blank").name, "");
});
test("searches for the place itself, not the whole question", () => {
  for (const [words, name] of [
    ["Angallu village, Annamayya district", "Angallu"],
    ["Bhawanipatna", "Bhawanipatna"],
    ["Karimpur in Nadia district", "Karimpur"],
    ["weather in Sri Kalahasti tomorrow", "Sri Kalahasti"],
    ["PIN code of Kalugumalai", "Kalugumalai"],
  ] as const)
    assert.equal(placeName(words), name);
  assert.equal(findSite("pincodes")!.search!("Angallu village"), "https://api.postalpincode.in/postoffice/Angallu");
  assert.equal(sourceOf("https://api.postalpincode.in/postoffice/Angallu").name, "Postal PIN Code");
});

test("one website cannot fill the whole list, and one that refused us goes last", () => {
  const page = (url: string) => ({ url });
  assert.equal(siteOf("https://myaadhaar.uidai.gov.in/x"), "uidai.gov.in");
  assert.equal(siteOf("https://www.example.co.in/"), "example.co.in");
  assert.equal(siteOf("https://news.example.org/"), "example.org");
  const many = [
    "https://a.gov.in/1",
    "https://b.a.gov.in/2",
    "https://a.gov.in/3",
    "https://a.gov.in/4",
    "https://news.example.org/5",
  ].map(page);
  assert.deepEqual(
    mixed(many).map(({ url }) => url.at(-1)),
    ["1", "2", "5", "3", "4"],
  );
  assert.equal(wasTurnedAway("https://blocked.example.net/"), false);
  turnedAway("https://www.blocked.example.net/page");
  assert.equal(wasTurnedAway("https://blocked.example.net/other"), true);
  assert.deepEqual(
    mixed([page("https://blocked.example.net/a"), page("https://open.example.org/b")]).map(({ url }) => url),
    ["https://open.example.org/b"],
  );
  assert.equal(
    mixed([page("https://blocked.example.net/a")]).length,
    1,
    "it is tried again when there is nothing else",
  );
  assert.ok(
    turnsRobotsAway("block\nWeb Page Blocked!\n\nThe page cannot be displayed. Please contact the administrator."),
  );
});
