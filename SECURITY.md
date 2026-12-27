# Security policy

People share questions, reminders and phone numbers with this service. We take reports about it seriously.

## Report a weakness

**Do not open a public issue.** Use [a private report on GitHub](https://github.com/JakkulaVeerababu/trunk-call/security/advisories/new). Only the maintainers can read it.

Please include the steps, what you expected and what happened. Use invented names and numbers. We aim to answer within three days.

Only the latest version on `main` gets fixes.

## What matters most

- Reading or changing another person's callbacks, private tasks, letters or watch links.
- Making the operator call a number, send a form or spend credits without consent.
- A web page that makes the operator follow its instructions, or state something the page does not prove.
- Keys, phone numbers or transcripts that become visible to others.

## Test safely

Use your own copy and your own number. Do not test on the live service with other people's data, do not place calls to other people, and do not try to exhaust its daily budget.

## How the service protects callers

| Risk | Protection |
| --- | --- |
| Instructions hidden in a page | Page text is untrusted. [Code checks each quote](src/operator/proof.ts) against the page, and [a gate](src/operator/gate.ts) reviews every action. |
| Calls nobody asked for | [Only the caller's own Indian mobile number](src/phone.ts) can be called, after consent, with [limits per number](src/dial-limit.ts). |
| Shared family phones | [Private tasks](src/private-tasks.ts) need a code before any detail is spoken. |
| Unexpected cost | [A daily budget](src/budget.ts) stops new calls and searches. |
| Leaked secrets | Keys live only in `.env`, which Git ignores. |
