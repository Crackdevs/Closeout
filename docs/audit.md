# Closeout · Cross-platform release audit

**27 December 2026 UTC · BNB Privacy Hackathon · Nym track**

The production app completed the same live payout review through Nym on Debian 13 and Windows. Both browsers linked the saved proposal, detected the two kinds of mismatch, exported evidence, completed the matching review and held a second claim against it. On Linux a second public payout also passed in a separate profile after restarting the browser. Four historical BSC payments were independently retrieved from the guest. All local approvals in this exercise are synthetic.

[Combined evidence](../reports/acceptance.json) · [Debian browser](../reports/live-acceptance.json) · [Windows browser](../reports/windows-browser.json) · [Restart](../reports/independent.ndjson) · [Test results](../reports/validation.json) · [Earlier Windows release](windows-audit.md)

## What a reviewer can reproduce

Use the local agent for live checks. The standalone page and the static site use the recorded statement. Loading A and choosing **Before signing** lets a reviewer compare an unsigned proposal to the list. Save it, then verify the executed transaction through Nym. A green result requires a matching review, complete public evidence and a fresh finalized block. Complete the review only once. A missing response means the payment is unconfirmed. Retry the read through Nym and avoid sending another payment.

### Real browser checks with public A

Both tests used the production HTML, CSS and JS. The build fingerprints matched between Windows Chrome 159.0.8154.108 and Linux Chromium 161.0.8219.4. Each row lists the elapsed time to the visible result in seconds. Retries are separate attempts.

| Action | Windows | Debian | Observed outcome |
| --- | ---: | ---: | --- |
| Deliberately stop the worker during a read | 14.347 | 18.324 | Unconfirmed. Completion unavailable |
| Retry with a changed wallet | 29.879 | 36.592 | Held, one exception |
| Swap two amounts at 390 × 844 | 34.549 | 46.110 | Held, two exceptions |
| Restore matching proposal and list | 44.274 | 49.611 | Finalized and reconciled. Saved and reopened |
| Attempt reuse | 38.594 | 42.265, 44.175, 34.894 | Held. Two Linux reads were unconfirmed before the successful duplicate check |
| Explicitly cancel a pending read | 12.372 | 25.266 | Unconfirmed |

Windows made six verification requests and Debian made eight. Each launched one worker job. Each browser downloaded four sets of evidence, with exception counts of 1, 2, 0 and 0. In the duplicate case, the event records were already claimed even though the amounts and wallets matched. The Playwright observers recorded no unexpected submissions, off-origin page requests or page errors in either final run. The agent made the outbound calls.

### Ordinary review with public D

The [independent script](../scripts/live-independent.ts) used a separate browser profile with a reversed, reconstructed list and no proposal. It verified two transfers totaling **461.574883449883449884 USDT** in 48.167 seconds. The test completed the review, closed the browser, reopened the same profile and located the saved review. A fresh lookup took 28.928 seconds and held the duplicate. The two downloads verified signatures, payout rows and routes. Both showed inclusion at 106859067. The observed finalized heights advanced from 141707748 to 141707820. The browser made two submissions and recorded zero off-origin requests or page errors.

### Fixes and retesting

- The first Linux browser suite passed 51 of 54 cases. At 568 × 320 the last edge of the recipient navigation could fall outside the viewport. The footer now keeps at least 2 CSS pixels clear in short landscape views. In the [rotation check](../reports/rotation.json) all four states had fully visible 48-pixel buttons, a successful center hit and zero horizontal overflow.
- The other two cases reached automation time limits during a cold browser start and a pair of accessibility scans. The first live Linux A run also stopped while trying to open a new review after saving. Browser scripts now wait for the local review control to appear. The accessibility case has a 90-second budget. Production verification, freshness and network timeouts are unchanged.
- The corrected Linux build passed lint, type checking, **99 unit tests**, offline verification, sample checks, the production build and **54 browser tests**. The three affected checks also passed on Windows. The full live A workflow then passed on both operating systems. The recorded report now reads its platform label from its own data.
- The combined file preserves the initial attempts under `earlier`. The first Linux D run needed one retry in each pass, and the first Windows A run needed one retry on reuse. The final D run completed both reads without retries. The live results above are distinct from the deterministic browser suite.

[Linux desktop](screens/linux-match-1440.png) · [Linux narrow review](screens/linux-changed-360.png) · [Landscape navigation](screens/linux-landscape.png) · [Test coverage](testing.md)

## Nym performance on two operating systems

Each benchmark used ten independent tunnel starts on public A. Each start attempted transaction, receipt and paired inclusion/finality reads twice. Each completed trial then checked the echo address. The guest and host shared hardware and internet access. Runs were on different dates and overlapped other tests, so they cannot establish relative platform speed or a service guarantee.

| Observation | Windows · 25 Dec | Debian · 27 Dec |
| --- | ---: | ---: |
| Ready tunnels | 10/10 | 10/10 |
| Completed all six timed flows | 10/10 | 9/10 |
| Successful timed flows | 60/60 | 54/55 attempted |
| Direct timing controls | 60/60 | 60/60 |
| Usable echo addresses different from the control and found in the exit directory | 10/10 | 9/9 |
| Median tunnel startup | 14.941 s | 16.294 s |
| Direct RPC attempts observed on the protected path | 0 | 0 |

Linux trial 6 opened its tunnel but the first transaction lookup reported an unavailable route after 24.079 seconds. The remaining five timed samples and the echo were skipped. This was classified as an unavailable route. The benchmark did not report a timed RPC deadline for that sample. In all, **19 of 20** independent starts across both dates completed the six flows. Echo comparisons were made in memory and the exports omit addresses.

Medians below are milliseconds for successful calls. First and repeat refer to an already initialized tunnel. The last pair of columns uses separate direct controls inside the guest. Setup time is excluded.

| Flow | Windows first | Windows repeat | Linux first | Linux repeat | Linux direct first | Linux direct repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Transaction | 7,943.5 | 957.5 | 8,837 | 943 | 599.5 | 87.5 |
| Receipt | 1,000.5 | 1,408 | 1,117 | 1,520 | 102.5 | 63 |
| Inclusion and finality | 3,073 | 3,442 | 2,770 | 4,637 | 160 | 154 |

### Privacy observations

- Five deliberate mid-request interruptions per benchmark stopped the worker. Every post-shutdown read was refused. The startup and read timeout controls expired as intended. The application counter checks covered protected TCP, DNS and HTTP activity, unexpected TCP connections and UDP.
- Two Linux list comparisons made eight identical method and parameter requests each. One matched, the other held a changed wallet at the same total. The finalized height changed. Normalized worker request digests agreed and neither test label was observed. The two reads took 32.718 and 15.916 seconds. See the [isolation method](isolation.md).
- The local pooled control observed two requests on one connection. Three guarded worker attempts were refused. Two [Linux `strace` observations](../reports/linux-connect.ndjson) followed disposable jobs and their children. Both saw three port 443 connection attempts and two on 9001. The first counted seven additional local or other calls. The second counted eight and grouped four port-zero attempts separately. These counts provide a second observation of the application, without identifying targets or confirming packet contents. Only aggregate counts were kept.
- The report records deliberate direct measurements with fixed public A separately. The production verifier does not switch to direct RPC when Nym fails. The browser sees loopback only. Topology and gateway setup still expose connection metadata. A single BSC provider supplies chain evidence. Nym does not conceal the public transaction. See the [outbound inventory, controls and blind spots](transport.md).

## Four independent command-line reads

These are historical transactions fetched afresh in the Linux guest. Every successfully saved capture includes eight protected calls, signature verification and a clean shutdown. Against the archived Windows captures, the only changed field was the latest finalized head. Times include the CLI's full verification and shutdown.

| Public payout | Inclusion block | Finalized height observed | Recipients’ transfers | Exact USDT total | Successful read |
| --- | ---: | ---: | ---: | ---: | ---: |
| [A](../fixtures/A.nym.json) | 106884790 | 141705719 | 4 | 380 | 64.054 s |
| [B](../fixtures/B.nym.json) | 106880657 | 141705925 | 3 | 212.013888888888888889 | 90.199 s |
| [C](../fixtures/C.nym.json) | 106521466 | 141706160 | 9 | 1008.037491255000010451 | 98.336 s |
| [D](../fixtures/D.nym.json) | 106859067 | 141706884 | 2 | 461.574883449883449884 | 59.906 s |

D initially timed out during setup after 92.228 seconds, before any RPC was sent. Its explicit retry succeeded. C has nine movements across three wallets. The reviewer holds ambiguous repeated wallets. These checks establish the public movements only. Actual payer approvals are unknown.


## Reproduce

The tested second environment used a clean Debian 13 x64 cloud image, Linux 6.12.122+deb13-cloud-amd64, three virtual CPUs and 2,304 MiB RAM under QEMU 11.2.0 with Windows Hypervisor Platform. The guest used an isolated disk, its own Linux runtime, browser, package cache and loopback interface. It shared the physical Windows machine and network through NAT. No hosted application, paid machine or additional account was used.

On Debian 13 with Node 24.24.0 and npm, run the following from a fresh source copy. The offline checker verifies artifacts against the packaged observations. Use it before commands that replace fixtures or reports.

```sh
npm ci
npx playwright install --with-deps chromium
npm run lint
npm run typecheck
npm test
npm run offline
npm run samples
npm run build
node scripts/check-release.ts
npm run e2e -- --reporter=list
```

The Linux tests used the Playwright headless Chromium shell and its Debian libraries. The replay suite ran with only a loopback interface. Browser regression tests intercept verification calls and make no live network claims. The separate commands below use real Nym reads. Use a disposable copy. Start with 43156 free.

```sh
node scripts/live-browser.ts --full
node agent/server.ts
```

While the server is running, execute `node scripts/live-independent.ts` in a second terminal. Close the server after the check. Run the remaining measurements in another fresh copy. The last command includes direct public controls and the echo comparison. The optional system observer requires Python 3 and strace.

```sh
node scripts/live.ts A B C D
node scripts/isolation.ts
node network/observer-control.ts
python3 scripts/observe-linux.py
node network/diagnose.ts
```

For the full product checklist, see the [original specification audit](windows-audit.md), [financial rules](accounting.md), [judging guide](judging.md) and [submission kit](submission.md). The in-app walkthrough intentionally preserves the recorded 23 December report, and the longer captioned demo uses earlier captures. The separate combined report contains the latest evidence.

### Remaining scope

No independent ISP or physical phone was tested. Phone screens and touch used browser emulation. The cross-platform measurements above were collected before the public deployment. The [website](https://crackdevs.github.io/Closeout/) uses a later UI with full-contrast transitions and a source download. Its [build manifest](../reports/public-build.json) separately identifies the deployed files. The [HackQuest schedule](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) still showed 15 January 2027 at 23:59 UTC on 27 December. Video and X publication and the final submission still require approval. No payment, signing or contract deployment occurred.
