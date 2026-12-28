# Trunk Call Connect

[Play both sides of a family message](https://13-234-200-110.sslip.io/#connect) · [తెలుగు](https://13-234-200-110.sslip.io/#connect/te) · [हिन्दी](https://13-234-200-110.sslip.io/#connect/hi)

The practice page is a scripted, text-only simulation. The telephone pilot has a separate private directory, delivery queue and inbox. There is no public dial form. Use it for ordinary family updates. Delivery depends on the carrier, consent, current evidence and available credits. For urgent news, contact the person directly.

## Try the phone pilot

An organiser first verifies the participants in person and enrols their personal mobile numbers in one family. Each person receives their own set of single-use Connect codes. Keep them private. Use a fresh code for each session. Only use a code issued specifically for Trunk Call. Never give a bank code, password or SMS code.

1. **Recipient.** Call Trunk Call from the registered mobile. Say “Open Connect”, then your code, digit by digit. Say “Allow Veera”. Listen to the name before agreeing. Only Veera can now send messages under this permission.
2. **Sender.** Open Connect on your own mobile. Say “Remember Sita as Mom” and confirm. Say “Contacts” to check who has given permission. One nickname can refer to one member of your family.
3. **Message.** Say “Call Mom and tell her I’ll come home later.” The operator checks the real contact and repeats the instructions. You can add “Speak to her in Telugu”, “Try again after ten minutes” or “Ask for a reply”. Listen to the updated readback. Say “Yes” once to queue it. If anything is wrong, decline and start the request again.
4. **Delivery.** The AI announces a private message. The recipient says “Open Connect”, gives their own unused code and asks for “Inbox”. The initial greeting contains neither the sender nor the message. They can hang up and call the known service line instead. If a code is unavailable the organiser can issue another set.
5. **Response.** Say “Repeat” to hear the selected message again. “Received”, “అవునండి అందింది” and “हाँ, मिल गया” acknowledge it. A question, denial or “Yes” alone leaves it unconfirmed. Say “Reply, come home safely” to dictate a reply. Confirm the readback. Say “No” to discard a draft. A reply goes to the original sender’s inbox. If they requested a callback, the operator also attempts a private notification. Replies cannot start further automatic replies.
6. **Check.** Open a new session and say “History” to check outgoing attempts or “Inbox” to hear messages. Say “Next” to advance. During History, say “Receipt” for the selected message. This private timeline distinguishes a dial request, a carrier connection, opening a message in the inbox, an explicit acknowledgment and a confirmed reply. A carrier connection alone never proves the listener heard the words. An inbox opening records the request for a message even if audio playback is interrupted.

### If a family call is waiting

Keep one unused code for delivery after setup. Codes last 24 hours. A notice scheduled for a later day may need a fresh batch. Before lookup and again before reserving a call, the dispatcher checks for an unused recipient code valid for more than two minutes and an active login window. This leaves time for ringing and entering the code. A login pause or missing code puts the message on hold. No attempt or reservation is made while it waits.

If History says “awaiting access”, the recipient can renew privately with the organiser. Never send a code to the sender. A login pause ends automatically when enough failed attempts have aged out. When access returns, the operator rechecks permission, timing, evidence and credit limits. The original deadline and retry limit stay in force. The sender can say “Cancel this message” and confirm while it waits. A fresh code cannot revive a cancelled, blocked or expired message. The same protection applies to callback requests for replies. An inbox-only reply needs a private login to read it but requires no dial.

### Language and time

| English | Telugu | Hindi |
| --- | --- | --- |
| Open Connect | కనెక్ట్ తెరువు | कनेक्ट खोलो |
| Call Mom and tell her I’ll be late | అమ్మకి కాల్ చేసి నేను లేట్‌గా వస్తానని చెప్పు | मम्मी को कॉल करके बताना कि मैं देर से आऊंगा |
| Inbox | సందేశాలు | इनबॉक्स |
| Received | అందింది | मिल गया |
| Repeat | మళ్లీ చెప్పండి | दोबारा सुनाओ |
| Reply, come safely | జవాబు జాగ్రత్తగా రా | जवाब आराम से आना |
| History | చరిత్ర | इतिहास |
| Receipt | రసీదు | रसीद |
| Stop Connect | కనెక్ట్ ఆపు | कनेक्ट बंद करो |

Calls use India time. Say “Language Telugu” to set a preference or “Quiet hours 20 to 8” to avoid calls from 8 PM to 8 AM. The default is 9 PM to 7 AM. A request outside the window waits until an allowed time. The readback warns about that delay. Choose a different deadline if there is no permitted window. The default window lasts 24 hours from the requested time. You can plan up to seven days ahead.

The readback quotes the proposed message in the original language. Sarvam can translate delivery text and replies between English, Telugu and Hindi. Non-English pairs use English as an intermediate language. Translation can change nuance. Use the native script when possible. Romanised speech and unusual phrasing can require a retry. Avoid numbers, account credentials and sensitive details.

### Examples

- “Call Dad tomorrow at 7 AM and remind him about the appointment.”
- “Wish my sister happy birthday tomorrow at 7 AM.”
- “Call Mom, Dad and Sita and tell them I reached safely.” Each person needs permission. The operator makes separate calls.
- “If train 12727 yesterday is more than thirty minutes late at Secunderabad, inform Dad.” Give the day the train started, its five-digit number and the destination station. The default origin date is today. Connect requires a recent movement and a matching future arrival estimate. Both delays must exceed the threshold. It cannot calculate travel from the station to your house.
- “If it rains in Hyderabad tomorrow, inform my father before 6 AM.” This checks forecast precipitation for a supported town. It cannot confirm observed rainfall. An early deadline may require sending the forecast the previous evening.

Train observations older than 15 minutes and forecast updates older than six hours cannot trigger a call. Missing, conflicting or stale evidence leaves the lookup pending for another check, normally ten minutes later within the allowed window. Source pages can change. The automated suite uses saved examples.

### Control and retention

- Say “Cancel last message” and confirm to cancel pending attempts. From History select a message and say “Cancel this message”. A group cancellation covers that group’s remaining attempts. A dial already handed to the carrier cannot be recalled.
- “Block Veera” removes permissions and the active conversation in both directions. “Stop Connect” stops Connect notices to this line and revokes incoming permissions. “Resume Connect” requires a private session. Allow each sender again. “Stop” alone closes the current session.
- “Erase messages” clears that member’s threads on both sides and cancels outstanding work. For account removal, ask the operator to forget the enrolment.
- The phone service encrypts the pilot snapshot in SQLite with a dedicated key. It clears message content and conditions when the window expires and removes records after ten days. Attempts retain quota information for up to two days. Members remain until removed. Provider audio and transcripts and any earlier backups have separate retention settings.
- The pilot supports up to 64 enrolled accounts, ten new recipient messages per sender per rolling day and three recipients per group. Default call ceilings are six attempts per India day across Connect, three per sender, two per recipient and at least five minutes between attempts to the same number.
- The dispatcher reserves an estimated ₹5 for each attempted call before requesting a dial. Pending estimates count against subsequent Connect checks for up to ten minutes. Global phone credit and dial limits still apply. An estimate is not a carrier billing cap. A retry requires explicit permission and a matching busy or unanswered result. At most one retry after 5 to 60 minutes is allowed. Unknown outcomes never trigger an automatic retry.

## Operator setup

Keep this on the [phone service](phone.md). Verify that the line supports outbound calls, each number is eligible and each participant agrees to calls and voice processing. Confirm the actual caller identifier reaches the operator, and verify the [outbound result webhook](https://docs.sarvam.ai/api-reference/instant-outbound/webhook-payload). Only a matching signed delivery and provider attempt may update the carrier outcome.

Set a separate random 32-byte key encoded as 64 hex characters in the protected phone environment as `CONNECT_KEY`, and set `CONNECT_ENABLED=1` on the phone process only. The key must be stable across restarts. Keep a protected recovery copy separate from the database. The web service needs neither setting. A missing key or unreadable database leaves Connect unavailable. Disable the pilot by setting `CONNECT_ENABLED=0` and restarting the phone service. Review pending jobs before reactivation.

Run these commands as the phone service user from its working directory in a private terminal. Use a separate family identifier for each household. Verify number ownership, identity, consent and permitted calling times in person before enrolment. Keep names short and distinct. Do not include numbers or codes in command arguments, recordings, issues or public logs.

```sh
node --env-file=.env scripts/connect-admin.ts enroll
node --env-file=.env scripts/connect-admin.ts issue
node --env-file=.env scripts/connect-admin.ts report
node --env-file=.env scripts/connect-admin.ts forget
```

Enrol and issue display one to ten codes once. The default batch has two codes for setup and delivery. Verify identity and consent in person before issuing a replacement. A new batch replaces unused codes and expires after 24 hours. Eligible held calls can resume immediately after renewal. Each code works only for that mobile. Five incorrect attempts in 15 minutes pause access. Replacing codes leaves the pause intact. Give the code within one minute of the initial prompt. Authenticated sessions last four minutes at most and close on hang-up.

The aggregate report counts attempts and reserved estimates for the current India day. The remaining counts describe records still retained, including held jobs within the queued total. Delivery milestones count messages once per stage. Only explicitly observed stages are recorded for older messages. A confirmed reply counts toward acknowledged messages. The report lists no names, codes, message contents or phone numbers.

Run `node --test "test/connect*.test.ts"` to exercise the simulation, parser, dispatcher and offline source checks. No participant is contacted by these tests.
