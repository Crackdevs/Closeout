# Closeout · Nym judging guide

The [HackQuest Nym track](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) listed these weights when checked on 27 December 2026. [Sponsor review and primary sources](sources.md) include the submission deadline. The entries below map evidence to the rubric. No score is claimed.

[Final release audit](audit.md) · [Release measurements](../reports/acceptance.json) · [Browser evidence](../reports/live-acceptance.json)

| Criterion | What to try | How to test | Inspect |
| --- | --- | --- | --- |
| Network-flow coverage · 30% | Run a local check, inspect **View evidence** and compare two synthetic lists. Interrupt an outstanding read. | `npm run isolation`, `npm run live:browser -- --full`, [HTTP and session tests](../tests/agent.test.ts) | [Outbound inventory and limitations](transport.md), [same RPC trace check](../reports/isolation.json), [browser interruption](../reports/browser-live.json) |
| Routing report · 25% | Select **Nym routing report** in the recorded walkthrough. Download redacted JSON. Compare successful first and repeat medians, failures and exit checks. | `node network/observer-control.ts` and opt-in `npm run diagnose` | [Report](transport.md), [raw timings and censored echoes](../reports/routing.json), [pooled socket and worker controls](../reports/controls.json), [Windows observations](../reports/job.ndjson) |
| End-to-end BNB functionality · 25% | Change one wallet, restore, then swap two amounts. Under **Start local review**, compare a proposal, verify through Nym, complete and reopen. | `npm run live -- A B C D`, `npm run offline`, `npm run e2e` | [Verified evidence](../fixtures/), [Linux attempts](../reports/acceptance.json), [earlier attempts](../reports/retrieval.ndjson), [proposal and roster tests](../tests/core-review.test.ts), [two tabs](../tests/review.spec.ts) and [restart](../tests/durability.spec.ts) |
| BNB stack · 20% | Inspect chain 56, token contract, transfer logs and finalized head. Verify the exact payment selector, calldata and signer. | `node --test tests/core-evidence.test.ts tests/rpc.test.ts` | [Combined BSC method and fallback](../network/rpc.ts), [contract pins](../core/pins.ts), [code sources](sources.md), [event accounting](accounting.md) |

## Evidence trail

- The recorded walkthrough uses [archived A](../fixtures/A.json). It requires neither wallet nor live connection. The original file has an inclusion summary and a historical finalized head.
- The independent live check of [A](../fixtures/A.nym.json) contains the block transaction list, finalized header fields and code reads. [B](../fixtures/B.nym.json), [C](../fixtures/C.nym.json) and [D](../fixtures/D.nym.json) also came through Nym. A fresh review reads again. Replaying a file is never a current live check.
- The [cross-platform audit](audit.md) records ten complete Windows sessions on 25 December and nine complete sessions in Debian on 27 December. The [Linux observer](../scripts/observe-linux.py) adds aggregate connection counts. Live browser runs on both operating systems used the same production assets.
- In the recorded 23 December report, eight of ten benchmark sessions completed the timed checks and echo comparison. One setup failed and another session timed out on inclusion and finality. The raw JSON includes the failed samples. The echo addresses are omitted. One machine produced these measurements.
- [Two real traces](isolation.md) use the same public hash. Only the local roster changes. Comparing normalized methods and parameters at the worker boundary keeps different request IDs and the moving finalized head from masking a leak.
- [Browser interruption evidence](../reports/browser-live.json) records the pending worker dispatch, the unconfirmed verdict, a second explicit request, evidence download and reopening. The [current demo capture](../reports/ui-capture.json) shows an explicit user cancellation followed by a fresh Nym verification with the reconstructed proposal linked. The video labels the shortened wait. An [earlier diagnostic recording](../reports/video-take.json) separately interrupted a worker.

The browser suite uses isolated replay responses for deterministic fault and ledger tests. The separate opt-in browser diagnostic uses real Nym traffic and kills the network worker without manufacturing a result. See [validation](testing.md) before interpreting either. Never run direct diagnostics on a private transaction. Their control process accepts only fixed public A.
