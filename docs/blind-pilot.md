# Independent review of private field trials

Use this with the [field recorder](field-tests.md#run-a-private-study). The recorder plans ten volunteers and three tasks per person. Two people fluent in the caller’s language grade the same attempts independently. The tool reads local files, places no calls and has no upload or publication mode.

## Before the first trial

- Choose two reviewers who did not build the feature under test. Label them A and B. Record no reviewer names in study files. Agree on the task wording, reference source, comparable units, local date and callback time window in advance. Use new questions outside the engineering test set.
- Explain that two people will observe and grade the attempt. Obtain permission for participation, observation by both reviewers and, independently, any real phone callback. Respect refusals. Skip anyone who declines and follow the recorder’s withdrawal process if consent changes. Seek separate permission for any public reporting.
- Use the recorder’s eight-character **Trial ID** to link an observation to a checklist. Use only fictional details in requests. Keep the handset, contact information, authentication codes, recordings, transcripts and private documents out of reviewers’ notes. Never ask a caller to disclose a password or verification code.
- Have each reviewer independently watch the consented trial without seeing the recorder’s grade or the other reviewer’s marks. Record checks against the trial ID immediately on separate checklists kept offline. Retain failed, assisted and slow attempts. The observer records the first audible response and the first useful answer separately. A progress phrase can count only as first audio.

## Score the checks

Use `pass` for a witnessed correct result, `fail` for a witnessed failure, and `unobserved` for insufficient evidence. Leave `null` for an unfinished check. Use no free text. A failed callback stays in the data even if no answer could be assessed.

| Task | Check | Evidence required for a pass |
| --- | --- | --- |
| Market comparison | `sameGradeAndLoad` | Both offers describe the requested crop, grade and quantity. |
| | `sourceDateAndUnits` | Independent source checks agree with the locations, dates, market type and units spoken. |
| | `netProceeds` | The reviewer recomputed both totals with the actual deductions. |
| | `recommendedMarket` | The spoken choice and reasoning match the comparison, including any tie. |
| Buyer pickup | `pickupTerms` | The buyer’s rate, load, payment basis and collection terms were understood. |
| | `allDeductions` | Commission, freight and other agreed deductions apply to the correct option. |
| | `netProceeds` | Recalculation confirms both net amounts. |
| | `recommendedOption` | The comparison and recommended option follow from the checked amounts. |
| Handset callback | `agreedHandset` | The agreed telephone actually rang. A simulated ring or browser event is ineligible. |
| | `timelyReturn` | It rang inside the agreed window. |
| | `correctSpokenAnswer` | Both the content and language of the audible answer were correct. |
| | `explicitReceipt` | The recipient explicitly acknowledged hearing the message. A connection alone is insufficient. |

If a return call never arrived, mark the ring, timing and receipt checks as failed and the absent spoken answer as unobserved. If the reviewer was absent, mark the affected checks unobserved. Never infer a receipt or a timing.

## Prepare and compare the sheets

Save the consented study first. Work in a private folder outside the repository. The commands below assume the project root as the working directory and an existing private directory in the parent folder. Use fresh filenames to avoid overwriting a completed sheet.

```sh
node scripts/grade-pilot.ts --sheet A ../private/study.json > ../private/A.json
node scripts/grade-pilot.ts --sheet B ../private/study.json > ../private/B.json
```

Give each reviewer only their own blank JSON sheet. It contains the trial prefix, task and required checks without the observer’s results, prices, timings, languages or participant grouping. Each reviewer transfers their marks to the matching trial and sets `independent` and `consentVerified` to `true` only when both declarations are true. No fields may be added. Preserve the sheet version and role. JSON files must be UTF-8.

```sh
node scripts/grade-pilot.ts --review ../private/study.json ../private/A.json ../private/B.json
```

The command rejects malformed studies, absent consent, duplicated trials, extra fields, incorrect reviewer roles and sheets from a different observed dataset. After any correction or withdrawal, discard affected exports, generate fresh sheets and transfer only still-consented grades. The version check catches mismatched files. Human oversight is required to establish that the participants, attempts and independent reviews were genuine. Never present test fixtures, practice sessions or fabricated ratings as field evidence.

## Read the private summary

- `recorded` includes all observed attempts. `unrecorded` counts the remaining slots out of 30, including withdrawn slots. `recordedFailures` counts incorrect, disconnected and unanswered attempts from the recorder independently of reviewer marks.
- Each attempt gets one review outcome. A disagreement between a pass and a failure takes priority. Otherwise any jointly failed check means failure. Remaining missing marks or unobserved checks mean incomplete. If every check passes but the observer recorded a failure, the result is a conflict. Only the remaining confirmed completions are verified. `verifiedUnaided` excludes assisted completions.
- `checks` shows the individual reasons including missing observations even when a different check failed. Investigate disagreements privately. Keep original independent grades intact. Do not discard mismatches or rewrite marks to achieve agreement.
- `verifiedPercent` counts verified task completions divided by **all recorded attempts** in that group, with one decimal place. It is hidden until five distinct people have evidence and there are no unresolved trials. It measures the observed group only. `complete` indicates coverage and resolution of all 30 trials, even if some failed.
- `firstAudio` includes observed failures. `usefulOnVerified` covers only verified completions. Only positive durations enter calculations. Each set shows timing coverage and missing counts. Median needs five distinct timed volunteers, and nearest-rank P95 also needs at least 20 timings. A ten-person pilot cannot establish population-wide reliability.
- Review [the recorder’s completion and cost targets](field-tests.md#run-a-private-study) separately. Keep the output private, including small counts. Remove files when the agreed review period ends.
