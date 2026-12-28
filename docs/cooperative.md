# Cooperative and family desks

Open [the desk](https://13-234-200-110.sslip.io/cooperative.html) at `/cooperative.html`. Try the three-load calculator without signing in. A ₹2,000 truck carrying 500, 700 and 800 kg costs those members ₹500, ₹700 and ₹800 respectively. The browser can do this example without sending anything to the server.

## Review a real sponsor proposal

Sign in as the cooperative coordinator. Open **Sponsored usage**, choose a period of one to 28 days in India time, set a request count within the group's capacity and enter the price per request or for the whole period. Start on a day with no earlier usage. Review the ceiling before saving. No outreach, charge or change to the daily call budget occurs.

Ask the prospective sponsor which community they would cover, whether the proposed ceiling is acceptable and what result would justify renewal. Record only their actual response and date, with their permission. A trial agreement or stated interest in renewal does not count as money received. Record a payment only after reviewing evidence separately. Avoid entering identifying details. Keep private exports outside source control.

After the pilot closes, enter the reviewed allocations as described below. The report waits for cost coverage on all usage before comparing assigned costs with modeled revenue or a reported payment. Those differences exclude unassigned overhead. They cannot establish profitability. Review the period before the displayed expiry date and remove the pilot when no longer needed.

## Sponsored requests and operating costs

The coordinator’s **Sponsored usage** tab covers the last 30 India calendar days. A request counts when someone joins a truck, sends a family task or asks for help. A repeated submission with the same request identifier only counts once. Replies, route agreements and reported completions may refer to earlier requests. The daily quota resets at midnight IST. The report contains aggregate counts and costs. Members cannot see the group report.

After reconciling costs for a closed day with activity, the operator can run `node src/cooperative-admin.ts allocation GROUP YYYY-MM-DD PAISE` as the web service account. Replace the three arguments with a group ID, day and reviewed whole paise. The entry is final. The average covers only the requests on costed days. Unassigned cost stays unknown. This command neither charges a sponsor nor issues a payment.

Before quoting a price to a cooperative, record its agreed spending ceiling, period and definition of success. Review the covered requests and [independently observed outcomes](field-tests.md) with the coordinator. Record whether they would pay to renew. A quota, an allocation or a completed demo alone cannot establish willingness to pay.

## Start a pilot

An operator with shell access provisions each group on the **web** server. Use the web service account in the application directory and a private terminal. On the standard two-service installation these are `trunkweb` and `/opt/trunk-call-web`. Node 24 or newer includes the required SQLite module.

```sh
# Create a cooperative, then issue personal accounts to two members.
node src/cooperative-admin.ts create growers "Growers Union" 30
node src/cooperative-admin.ts member growers
node src/cooperative-admin.ts member growers

# Alternatively create a family group with its own coordinator and quota.
node src/cooperative-admin.ts family household "Our Family" 5
node src/cooperative-admin.ts member household
```

Create and family each issue one coordinator account. Member issues a separate member account. Record each account ID privately for revocation. Deliver the one-time display of the private access code to its owner through a trusted channel. The code remains valid until revoked or rotated. Do not send codes in URLs, recordings, public logs or support requests. No registration or privilege assignment is available over HTTP.

Each group shares a daily allowance of coordination requests. A new truck participation request and a new question to the coordinator each consume one unit. Midnight in India resets the count. Withdrawing leaves usage unchanged. These units are independent of Sarvam credits and billing. The existing live call limits still apply.

```sh
node src/cooperative-admin.ts quota growers 50
node src/cooperative-admin.ts rotate growers ACCOUNT_ID
node src/cooperative-admin.ts revoke growers MEMBER_ACCOUNT_ID
node src/cooperative-admin.ts purge growers
```

Rotation replaces a lost code, including a coordinator code. Revocation removes the member, their records and their loads, recalculating other members’ shares. Set the allowance to zero to pause new sponsored requests.

## Try a complete workflow

### Use a private phone session

Sign in and choose **Phone access**. With the caller’s consent, enter the mobile that will call, then obtain a one-use pass. A trusted organiser can also issue one in person with `node src/cooperative-admin.ts pass GROUP ACCOUNT_ID` on the web server. The command prompts for the mobile. The eight-digit pass lasts 15 minutes, replaces any unused pass for that account and can only be redeemed on the specified line. The phone service must forward the actual calling number. Keep the long-lived account code off the voice channel. Provider audio and transcripts may be retained.

On a new call, say **“Open desk”**, **“డెస్క్ తెరువు”** or **“डेस्क खोलो”** in private and provide the one-use pass when asked. Access ends after four minutes or on hang-up. Say **“Stop”** to close earlier. No phone session starts a new call or sends a personal message.

| Task | What to say |
| --- | --- |
| Join a route | Say “trucks” and “next” to find a route. Say “join 500” for 500 kg and review the estimate. Say “confirm” to join. |
| Review a fare | Say “approve” or “leave” and confirm separately. Changed loads invalidate earlier approvals. A human coordinator still confirms the shares. |
| Review past decisions | Say “history” and “next” to hear your own recorded settlement compared with your estimate. These amounts are self-reported. |
| Ask for a private check | Say “review price” or “review truck”, listen to the request and confirm. Say “my reviews” to hear progress and “next” to advance. After a helpful answer, say “resolved” and confirm. |
| Request family help | A family member says “family transport”, “family price” or “family scheme”. Review and confirm. Say “status” or “withdraw” later. |
| Respond to a family request | The family coordinator says “status”, then “accept”, “decline” or “done”. Changes require a separate confirmation. The recipient must check the desk. |

The web process owns the desk. Set `TRUNK_BULLETIN_WEB=1` on a separate phone process on the same host. Block `/internal/*` at the public proxy. Only the web account should have access to the desk database.

### Use the web desk

For a disputed price or route, open [coordinator review](https://13-234-200-110.sslip.io/cooperative.html#review) as a cooperative member. Share only the details needed to check it. The desk sends no call transcript. A coordinator takes the request and includes the source with their reply. The member can then close it as helpful. Each new request uses one group allowance unit. Only one unanswered review per topic is allowed for each member. Requests expire after 14 days. This is an inbox checked by people, so a reply may take time.

1. The coordinator signs in and proposes a route, fare, capacity and closing time in India. Confirm the source. Leave phone publication unchecked for a private proposal.
2. Two members sign in separately, review the route and opt in with whole kilograms. Refresh the first member’s desk after the second joins. Each person approves their own exact share. Changes in membership reset approval for everyone. After all approvals the coordinator confirms the group shares. All bookings and payments remain with the people involved.
3. A coordinator posts a local price or buyer offer with the source, crop, grade, area and gross rate per kilogram. These are coordinator attestations. Confirm terms with the original source. Listings expire within 48 hours and truck proposals within seven days.
4. A member can explicitly share a short question and member ID with the coordinator. The coordinator replies in the desk. Refresh to see updates. Both sides should omit sensitive details.
5. A member can record the original estimate, accepted kilograms, price per kilogram and all charges. The desk calculates actual net and median absolute error. Self-reports remain separate from records whose receipts the coordinator reports having checked in person. No documents are uploaded. Family sales are visible only to the individual member. The organiser sees no sales or sales metrics.

## Public phone bulletin

Cooperative coordinators may separately opt each listing into the public telephone bulletin. Anyone with the public six-digit bulletin number can hear the latest active, published offer or open route. Only publish approved, non-personal information. Family desks have no phone publication option. Spoken examples use an illustrative bulletin number.

| English | Telugu | Hindi |
| --- | --- | --- |
| Cooperative offers 123456 | సహకార ధరలు 123456 | सहकारी भाव 123456 |
| Cooperative trucks 123456 | సహకార లారీలు 123456 | सहकारी ट्रक 123456 |

The bulletin reads public terms only. It cannot identify members by caller ID, reveal their loads, accept offers, place bookings or read questions. In the standard split installation, set `TRUNK_BULLETIN_WEB=1` in the **phone** service environment to forward explicit bulletin lookups to the web service on local port 8080. Restart that service after a configuration change. Never copy private desk data to the voice service.

## Operations and boundaries

- The desk stores hashed codes and group data in `data/cooperative.sqlite`. Protect that file and backups with service-account access and storage encryption. Member IDs are pseudonyms. The browser keeps the code in memory for the page session. Use HTTPS and sign out on shared devices.
- The pilot allows 500 members per coordinator, 30 active routes, 40 participants per route and 50 active price listings per group. Each group has one bounded SQLite snapshot. Keep this deployment on one host.
- Questions expire after 14 days, sale records after 30 days and duplicate-request receipts after 24 hours. Expired records disappear from results immediately and are removed from the stored snapshot on the next successful authenticated access. For inactive groups, schedule the local purge command daily and apply a matching backup policy.
- Members can delete individual questions and sales or withdraw a load. Coordinators can withdraw an offer or cancel a route. Transport totals are visible to members. Individual IDs and weights are visible to their owner and the coordinator.
- Run `node --test test/cooperative.test.ts` for offline coverage of isolation, public bulletin expiry, family privacy, fare rounding, consent, stale approvals, quota resets, code rotation, persistence and HTTP access. The tests use disposable accounts and a local loopback server.
