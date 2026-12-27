# Windows release audit · 25 December 2026

For the current build and Debian results see the [two-environment audit](audit.md). The measurements and commands below describe the Windows release at commit [`1425d51`](https://github.com/Crackdevs/Closeout/commit/1425d51).

**25 December 2026 UTC · BNB Privacy Hackathon · Nym**

The production browser verified a 380 USDT payout through the Nym mixnet. Substituting a wallet and swapping two amounts kept the same total and produced one and two exceptions respectively. Only the matching review could be completed. Reusing the same payout was held. The [restart test with public D](#ordinary-review-after-a-browser-restart) also verified the ordinary payment ledger. The live checks used public blockchain data and synthetic local approvals. The original payer's intended list is unknown.

[Raw release measurements](../reports/windows-2026-12-25/acceptance.json) · [Final browser run](../reports/windows-2026-12-25/live-acceptance.json) · [Build and tests](../reports/windows-2026-12-25/validation.json) · [Recorded routing report and network inventory](transport.md)

## Findings against the brief

| Section | What changed or was verified | Evidence |
| --- | --- | --- |
| 01 · Product and demo | Restored the exact opening question. The statement separates 380 funded, 380 received and zero remaining. Adding both legs gives 760 and double-counts the payout. Approval changes the allowance. | [Statement](screens/match-1440.png), [replaced wallet](screens/changed-360.png), [recorded walkthrough tests](../tests/review.spec.ts) |
| 02 · Sponsor and stack | Rechecked the [HackQuest schedule](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Nym guidance and BSC references. The four weights remain 30, 25, 25 and 20 percent. The published close is 15 January 2027 at 23:59 UTC. | [Sources](sources.md), [rubric](judging.md), [pinned dependencies](../package-lock.json) |
| 03 · Live slice | Repeated the archive replay and real mixnet retrieval of all four payouts. A capture is written only after signature, route, accounting and clean disconnect checks. No fixture allowlist in the agent. | [Fixture generator](../scripts/live.ts), [protected reader](../network/rpc.ts), public results below |
| 04 · Boundaries | Fixed job launch and message failures that could leave the agent busy. Require clean worker counters through shutdown. The browser now refuses truncated, contradictory, incomplete or stale proof, missing gateway observations and unexpected RPC sequences. | [Agent tests](../tests/agent.test.ts), [route tests](../tests/route.test.ts), [local state tests](../tests/local-state.spec.ts) |
| 05 · Financial review | Added receipt bloom, signed fee bounds, block uniqueness and timestamp consistency checks. A late file read cannot replace a newer selection. A suspended result expires. The same hash cannot be counted twice even if a later response shifts every event index. | [Accounting](accounting.md), [evidence](../tests/core-evidence.test.ts), [proposal and list](../tests/core-review.test.ts), [browser restart](../tests/durability.spec.ts) |
| 06 · Interface | Restored the specified paper, charcoal and deep teal palette. Inspected 1440, 1280, 1024, 768, 390 and 360 pixel layouts. The live swap ran at 390 pixels. The offline walkthrough tests keyboard use, reduced motion, reflow, touch, accessibility and downloads separately. | [Review screens](screens), [walkthrough](../reports/windows-2026-12-25/journey.json), [testing notes](testing.md) |
| 07 · Routing | Compared direct controls with ten independently started SDK workers, tested startup and RPC timeouts, interrupted outstanding reads, checked shutdown and compared two synthetic lists. Recorded every failed attempt in the earlier benchmark and Windows sampler. | [Measurements](../reports/windows-2026-12-25/acceptance.json), [isolation](isolation.md), [coverage limits](transport.md) |
| 08 · Delivery | Rebuilt the deployable recorded site, offline HTML and source package. Refreshed desktop and mobile clips. The longer demo is an earlier, captioned recording. Publishing remains subject to approval. | [Launch and troubleshooting](../README.md), [submission materials](submission.md), [license](../LICENSE) |
| 09 · Archived evidence | The trimmed fixture matches the JSON in the original prompt. Its SHA-256 after LF normalization is `64659238dd7945007dedea7b3e1abb76e319df87b14e2dc837e59710ea6aad10`. The archive stays separate from new network captures. | [Archive](../fixtures/A.json), [offline checker](../scripts/check-release.ts) |

The clean installation passed 99 Node tests and 54 Chrome tests. A separate offline walk captured 324 views. A partial visibility flag at a scroll boundary was checked with a passing touch regression. See [validation details](testing.md).

## Live production browser

Chrome 159.0.8154.108 ran the production build on the fixed loopback origin from 00:28:21 to 00:31:44 UTC. A reconstructed proposal was checked and linked locally with zero verification requests before payment review. These are individual elapsed times including setup and browser work.

| Action | Observed result | Seconds |
| --- | --- | ---: |
| Terminate the disposable job during the first pending Nym RPC | Unconfirmed, completion unavailable | 16.488 |
| Explicitly retry with one replaced wallet | Hold for review, one exception | 42.157 |
| Swap two amounts at phone width | Hold for review, two exceptions | 40.377 |
| Restore the matching list and verify | Finalized and reconciled, explicitly completed and reopened by ID | 30.842 |
| Start a separate review of the same payment | Hold for review, no new claim | 37.063 |
| Cancel during the transaction read | Unconfirmed, no completion | 20.184 |

The interruption harness confirmed one outstanding SDK dispatch 250 ms after dispatch began. The successful paths have no interruption preloader. Six explicit checks started six jobs. The browser observed six hash-only verification requests, zero external requests and zero page errors. Four downloaded evidence files passed verification. Their inclusion height was 106884790 and their finalized heads increased from 141312747 to 141312997. No label canary appeared in the downloads. This example uses the isolated practice ledger. Browser restart and competing tab tests use controlled replays.

## Ordinary review after a browser restart

The [independent browser test](../scripts/live-independent.ts) used public D through the ordinary form in a separate Chrome profile. It reversed the order of a synthetic CSV reconstructed locally from the captured payments, supplied the hash, and left the proposal field unverified. Both downloaded responses matched the captured amounts and transaction at block 106859067. Each successful lookup made eight Nym dispatches. No label canary was present in either evidence download.

| Action | Time | Outcome |
| --- | ---: | --- |
| Start an ordinary review, verify and complete | 39.906 s | Finalized and reconciled, recorded under Payment reviews |
| Restart Chrome, reopen the same ID and try the payment in a new review | 102.006 s | Unconfirmed, completion unavailable. The cause of the failed read was undetermined. |
| Explicitly press Retry through Nym | 23.986 s | Hold for review, already counted. A second completion was blocked. |

The three POSTs contained only the public D hash. The agent used the same production build as the A run. The two observed finalized heights were 141313566 and 141313853. The [attempt log](../reports/windows-2026-12-25/independent.ndjson) omits the CSV, local review ID and device addresses. This was a test of a synthetic list and the browser's ledger. It did not establish any real organization's approval.

## Fresh public evidence

Each row below is one separate command-line retrieval on the release installation, including eight SDK requests and shutdown. The earlier sweep is retained under `earlier.retrieval`. These are historical public transactions read afresh. No payment was created.

| Evidence | BSC block | Outgoing events | Exact token units | Seconds |
| --- | ---: | ---: | ---: | ---: |
| [A](../reports/windows-2026-12-25/fixtures/A.nym.json) | 106884790 | 4 | 380 | 59.092 |
| [B](../reports/windows-2026-12-25/fixtures/B.nym.json) | 106880657 | 3 | 212.013888888888888889 | 42.187 |
| [C](../reports/windows-2026-12-25/fixtures/C.nym.json) | 106521466 | 9 | 1008.037491255000010451 | 74.235 |
| [D](../reports/windows-2026-12-25/fixtures/D.nym.json) | 106859067 | 2 | 461.574883449883449884 | 63.980 |

C has three distinct destinations. Seven transfers share one wallet. The payment evidence verifies, but the one-row-per-wallet approval rule holds an ambiguous match. D was located independently. See the [public sources](sources.md). Canonical inclusion and finality depend on one HTTPS RPC provider. Closeout checks consistency without independently running BSC consensus.

## Release network measurements

One Windows x64 host, build 10.0.26300, Node 24.24.0, Nym mix-fetch 3.1.2, viem 2.58.15. The benchmark ran from 00:25:26 to 00:29:41 UTC, with two parallel lanes and other tests on the same host. Ten independent starts succeeded. Median startup was **14,940.5 ms**. Each row shows medians in milliseconds across ten successful calls per column. First and repeat are within one initialized tunnel. Inclusion and finality are one paired flow. These intervals should not be added to predict an individual review time.

| Timed flow | Nym first | Nym repeat | Direct first | Direct repeat |
| --- | ---: | ---: | ---: | ---: |
| Transaction | 7,943.5 | 957.5 | 543.5 | 59.5 |
| Receipt | 1,000.5 | 1,408 | 67.5 | 59.5 |
| Inclusion and finality | 3,073 | 3,442 | 133.5 | 129 |

All 60 timed Nym samples and all 60 direct control samples succeeded in this round. The diagnostic alone contacts the direct BSC endpoint with fixed public A, the address echo service and directory. All ten Nym echo observations differed from the direct control and appeared in the directory's exit set. The exported data omits both addresses. A directory match supports the observation without proving every path.

- Five deliberate interruptions in the benchmark stopped the worker. All ten post-shutdown attempts were refused. Deliberate setup and read deadlines expired. The protected counters recorded no direct RPC attempts. The local positive control observed two HTTP requests on one pooled connection and three worker refusals.
- Two real checks with synthetic lists returned a match and a wallet hold. Each made eight matching method and parameter requests. The finalized height changed. The canary count was zero.
- An independent Windows job first failed while reading the transaction. Its cause was unavailable. An explicit retry succeeded with 14 port samples. This evidence covers sampled ports and cannot identify all destinations, short-lived connections, native traffic or system DNS.
- The earlier ten-session trial had one unavailable transaction read, one repeat receipt timeout and one unavailable echo after successful flow checks. Eight sessions finished all six timed flows, seven returned usable echoes. The release bundle retains that trial and the earlier browser run under `earlier`. This small sample cannot establish a reliability guarantee.
- The application displays the separately dated 23 December report in its recorded walkthrough. The 25 December data here is exported separately so the original recording and trial remain reproducible.

## Reproduce

Install using the [Windows instructions](../README.md). Run the offline release checker immediately after building and before refreshing any stored capture. Its optional argument is the original prompt text file. It checks the supplied archive, four signatures, saved browser and route evidence, medians and built file hashes. The recorded files alone cannot establish a new live session.

```powershell
npm.cmd run build
node scripts/check-release.ts
```

Use a separate working copy for the following opt-in network commands. They write reports and public fixtures. Free port 43156 before the browser test. Only the final diagnostic below uses the separate direct internet controls. The independent sampler requires PowerShell 7 and Windows NetTCPIP.

```powershell
npm.cmd run live:browser -- --full
npm.cmd run live -- A B C D
npm.cmd run isolation
node network/observer-control.ts
node network/diagnose-job.ts --windows
npm.cmd run diagnose
```

For the separate D run, start the production agent with `npm.cmd run serve`. In another terminal run `node scripts/live-independent.ts`. This test uses a new profile inside `test-results`, opens it twice, and records a separate line per run in `reports/independent.ndjson`. It accepts no outside hash or CSV.

**Limits.** One Windows installation was available. The second working directory tests installation, on the same machine. Phone tests use Chrome touch emulation. No physical iOS device, second operating system or hosted CI run was verified. Private approvals remain on the reviewing device. The provider sees public lookup parameters, and Nym setup still exposes connection metadata to infrastructure. Clearing browser storage or changing profiles removes the scope of local duplicate protection. No site, repository, post or entry was published.
