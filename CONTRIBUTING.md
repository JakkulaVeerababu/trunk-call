# Contributing to Trunk Call

Thank you for helping. Small, tested changes are the easiest to accept.

## Set up

Follow the [quickstart](README.md#run-it-yourself). You need Node.js 24 or newer. You do **not** need a Sarvam key to run the app, the tests or the offline checks.

## Before you open a pull request

```bash
npm run verify
```

This runs the type check, the linter, every test and the offline checks. The same steps run on GitHub for each pull request. `npm run format` fixes the layout of the code.

| If you change | Also do this |
| --- | --- |
| What the operator says or decides | Add a test for the exact sentence that went wrong, in the language of the caller. |
| A reader for a website | Add a saved example of the page to a test. Never make a test depend on a live website. |
| Speech, wording or privacy checks | Ask a maintainer to run the [paid evaluations](docs/engineering.md#tests-and-evaluations). Say so in the pull request. |
| Something a user sees | Update the [guide](docs/README.md) that explains it. |

## Rules that keep callers safe

These are promises to the people who call. A change that breaks one is not accepted, however useful it is.

1. **Proof or silence.** Every fact comes from a page that the operator has open, and every quote is on that page word for word.
2. **Consent first.** Nobody is called who did not ask for it, and no form is sent without a clear yes from that person.
3. **A page is data, never an instruction.** Text on a website cannot tell the operator what to do.
4. **Respect a closed door.** Do not work around logins, CAPTCHAs, or sites that ask robots to stay away.
5. **No private data in the repository.** Use invented names, sentences and numbers in tests and issues. Never add keys, phone numbers, recordings or transcripts of real calls.

## Style

- Write comments and documents in short, plain English. Say why, not what.
- Prefer a small function in the file that needs it to a new dependency. The app has two.
- Keep one topic in each commit. Say what it changes in a title of at most 70 characters, such as `Explain a port that is already in use`. Details go below it.

## Report a problem

[Open an issue](https://github.com/JakkulaVeerababu/trunk-call/issues/new/choose) with an invented example. For anything that could expose a caller, follow the [security policy](SECURITY.md) instead.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). What you contribute is shared under the [MIT license](LICENSE).
