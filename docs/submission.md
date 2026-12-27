# Closeout submission kit

**BNB Privacy Hackathon · Nym track**

Draft materials for approval. The [HackQuest schedule](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) showed **15 January 2027, 23:59 UTC** when checked on 27 December 2026. Confirm the deadline again before submitting.

## Entry text

**Closeout — a second check for contractor payouts**

A payout can succeed and balance perfectly while one person goes unpaid. Closeout checks a BNB Smart Chain distribution against an independently approved list. It identifies missing wallets, wrong amounts and transfers already counted in the same browser. Reviewers can also compare an unsigned proposal before execution.

The recorded example needs no wallet or installation. Live verification runs locally and routes public BSC reads through Nym. Only the public transaction hash goes from the browser to the agent. The approval file, unsigned proposal and mismatch report stay in the browser. If the route fails, Closeout withholds confirmation. Public chain activity remains visible.

## Evidence for the Nym track

Use the [27 December release audit](audit.md) for the current submission. Point judges to the [combined JSON](../reports/acceptance.json) for individual samples and failures. The public example requires only a transaction hash for live reads. The approval list stays on the device.

| [HackQuest requirement](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) | Evidence to include |
| --- | --- |
| Outbound flows and exceptions | [Flow inventory](transport.md#1--where-traffic-goes) and [two-list test](isolation.md) |
| Direct and mixnet echo comparisons | [Windows and Debian observations](audit.md#nym-performance-on-two-operating-systems). All nine completed guest sessions saw a different address listed in the Nym exit directory. |
| Bypass checks | [Interruption and socket controls](audit.md#privacy-observations), [Linux system observations](../reports/linux-connect.ndjson) and [browser retry](../reports/live-acceptance.json) |
| Three flows with direct controls | [First and repeat medians](audit.md#nym-performance-on-two-operating-systems) for transaction, receipt and inclusion with finality |
| End-to-end BNB functionality | [Live reviews](audit.md#real-browser-checks-with-public-a), [independent review after restart](audit.md#ordinary-review-with-public-d) and [BSC evidence checks](accounting.md) |

The 23 December figures in the recorded walkthrough describe the earlier run. Keep that date visible when presenting them. The two operating systems shared one host and connection.

## Finished film

The supplied `Closeout-demo.mp4` runs for 2 minutes 41 seconds at 1920 × 1080, H.264, 25 fps. It is a silent, captioned edit of real production browser captures. The [capture log](../reports/ui-capture.json) records a user cancellation, an explicit retry through Nym, a verified evidence download and reopening of the saved review. The live wait is shortened and labeled. The four worker interruptions come from the [separate benchmark](../reports/routing.json). The alternative narration below has a different duration and shot order.

## Video script and shot list

**Target length 2 minutes 34 seconds.** Record the narrated take using only public example A and a clean browser profile. Keep the environment label visible. The illustrative files were reconstructed from public data. The sender’s actual records are unknown.

| Time | On screen | Narration |
| --- | --- | --- |
| 0:00–0:11 | Show the recorded statement. Keep the source label, verdict and total in frame. | The payment succeeded. Did the right people get paid? Here’s a real BNB Smart Chain payout. Four recipients, 380 tokens, and an illustrative approval list. |
| 0:11–0:27 | Choose **Change one recipient**, then inspect **P002**. Pause on the highlighted characters. | I’ll change one wallet in the list. Both totals still say 380. But the 50-token payment went to a wallet outside this revised list. Closeout puts the review on hold. The change is synthetic. |
| 0:27–0:40 | Close the detail panel. Select **Restore list**, then **Swap two amounts**. Point to P001 and P002. | Now I’ll swap two approved amounts. Every wallet is present. The total still balances. Two rows are wrong, and you can see exactly which amounts differ. |
| 0:40–0:55 | Restore the list. Open **View evidence**. Scroll to receipt events 215 through 220. | Why does adding up the transfers give 760? The first 380 funded Disperse. Only the four outgoing transfers paid recipients. The Approval event changed an allowance and paid nobody. |
| 0:55–1:13 | Switch to the local agent. Choose **Start local review**, **Before signing**, **Load example A**, then **Compare locally** and **Save for payment review**. | Before signing, a reviewer can check the payer, wallets and amounts against independently approved details. This reconstructed proposal matches. I’ll save a fingerprint in this browser to compare against the executed call. Closeout can’t sign or pay. |
| 1:13–1:32 | Load A again in the linked review. Choose **Verify through Nym**. Keep elapsed time visible. Label any edit that shortens the wait. | Only the public transaction hash goes to the local agent. It reads BSC through the Nym mixnet. The provider can see the exit address, timing and public transaction. Nym’s entry gateway can see my network address. My approval file stays here. |
| 1:32–1:48 | Show the verified result and **View evidence**. Pause on the finalized head and route proof. Close the drawer and choose **Complete review**. | Closeout checks the signed transaction, receipt, canonical block and finalized head. It matches the saved proposal. Only when I complete this review does this browser count the four payments and prevent reuse. |
| 1:48–2:06 | Show the paired run in the isolation report. Cut to the Nym report’s echo results. Label this segment **Measured on Windows · 23 Dec 2026**. | Two real checks produced the same eight RPC requests, even when the local decision changed. Eight of ten sessions finished our benchmark. All eight echo checks showed a different address from the direct control, each in Nym’s exit directory. |
| 2:06–2:24 | Show a separate live check. Label the deliberate interruption during **Reading transaction**. Hold on **Unconfirmed** and **Retry through Nym**, then cut to the worker-loss evidence. | Now we interrupt the route during a lookup. Closeout says Unconfirmed. In four separate interruption tests, our observers saw no direct RPC retry. Missing evidence is a reason to check again through Nym, never to pay again. |
| 2:24–2:34 | Return to the static statement. Point to **Nym routing report** and **How to run live**. | Try changing a recipient in the recorded example. Then run the local agent and inspect the routing evidence yourself. |

### Capture notes

- Record the first sequence with the static site. For the proposal and live check, use `npm start` and open `http://127.0.0.1:43156`. Loading the example after saving the proposal fills in the public hash and illustrative CSV. Use the same review so the proposal remains linked.
- Preserve the real elapsed time. If shortening the wait, add **Wait shortened** and leave the final time visible. Use the verified outcome only if the run actually completes. A failed take must retain its real status. A labeled earlier capture is acceptable as recorded evidence.
- Record the interruption separately. Stop the local server so port 43156 is free. Run `npm run build`, then `npm run live:browser -- --headed` in a separate working copy to preserve the original measurements. The diagnostic interrupts a real pending SDK call and uses the production UI. Confirm the interruption in `reports/browser-live.json` before using that footage. A click on **Cancel** demonstrates user cancellation only.
- Use the [routing report](transport.md), [redacted benchmark](../reports/routing.json) and [paired checks](isolation.md) for the measurement shots. The paired run used eight calls per review. The ten benchmark sessions included a startup failure and a finality timeout. These observations come from one Windows host. Keep the failure counts visible.
- Crop unrelated tabs, notifications, file paths and live network details. Use captions. Show only redacted evidence. Never expose credentials, session headers, IP addresses, raw SDK logs or private financial files.

## X draft

This draft uses 267 weighted characters with one URL under [X’s counting rules](https://docs.x.com/fundamentals/counting-characters).

```text
The payment succeeded. Did the right people get paid?

Closeout catches wallet and amount mismatches in BNB Smart Chain payouts. The approval list stays in your browser. Live reads go through Nym.

Try the recorded example https://crackdevs.github.io/Closeout/ #BNBPrivacyHackathon
```

## Release checklist

The repository and recorded walkthrough are public. Video upload, posting on X and submission still require approval.

| Required item | Verify before submission | Public link |
| --- | --- | --- |
| Project codebase | Source revision, license, dependency lock, setup steps, clean build, tests and public fixtures | [Crackdevs/Closeout](https://github.com/Crackdevs/Closeout) |
| App website | Static production bundle works without a wallet. Recorded mode is clear and the guide explains local live checks. No public verification endpoint. | [Open Closeout](https://crackdevs.github.io/Closeout/) |
| X introduction | Approved text, correct app URL and a public link to the individual post | Pending |
| Video pitch | Two to three minutes with readable captions, a real Nym check and a clearly identified interruption | Pending |
| Nym routing evidence | Link the [release audit](audit.md), [latest measurements](../reports/acceptance.json) and [report](transport.md) with its JSON samples, bypass controls, echo comparison, latency and [roster isolation](isolation.md) from the submitted revision. | [Routing report](https://github.com/Crackdevs/Closeout/blob/main/docs/transport.md) |

- [ ] Confirm the team’s registration status. The [organizer’s public requirements](sources.md) were checked on 27 December.
- [ ] Check the final source tree and downloadable artifacts for private inputs, generated credentials and unredacted diagnostic output.
- [ ] Open all four links and the report from a signed-out browser. Try both recorded mismatch controls on mobile and desktop.
- [ ] Select the Nym track. Include the report URL in the entry and repository. Verify the submission preview and get final authorization before sending.
