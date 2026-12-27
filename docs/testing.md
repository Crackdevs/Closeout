# Validation and reproduction

## Latest cross-platform run

See the [27 December audit](audit.md), [Linux suite](../reports/validation.json) and [redacted evidence](../reports/acceptance.json). The launch scripts now wait for the local review button on a cold browser. Browser test timeouts are separate from the network and freshness checks. The Linux replay suite ran with only loopback available. The live Nym browser jobs ran separately with outbound networking.

## Earlier Windows release check

The 25 December 2026 UTC release check used Node 24.24.0 and npm 11.6.2 on Windows. A fresh working directory used `npm ci --prefer-offline --no-audit --no-fund` against the release lockfile. A strictly offline installation had been unable to obtain a missing package from the cache. Browser checks used the production local agent and a separate static preview. All seven commands passed in the [release run](../reports/windows-2026-12-25/validation.json). The standalone files from both build directories matched byte for byte.

| Check | Result |
| --- | --- |
| Biome and strict TypeScript | Passed |
| Node tests | 99 passed, no skips |
| Offline verification | Archive A reproduces four transfers and 380 total |
| Vite production build and single-file export | Passed |
| Playwright with Chrome | 54 passed, including six first-visit cases, nine mobile cases, motion, keyboard return, filtered search, the 500-row preview, accessibility, storage and offline cases |

Run from the project folder with npm and Node 24.24. Install Chrome on Windows or run `npx playwright install --with-deps chromium` on Linux first. Stop any other Closeout server before testing.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run offline
npm.cmd run samples
npm.cmd run build
npm.cmd run e2e
```

The [CI definition](../.github/workflows/check.yml) targets Windows and Ubuntu. Follow the [hosted checks](https://github.com/Crackdevs/Closeout/actions/workflows/check.yml) for results by commit. Vite reports a module directive warning for Lucide's React client components. The application only renders on the client. Both the production bundle and the offline page were exercised. Chrome's test runner can also report a conflicting terminal color setting.

## What these checks establish

- The [financial tests](../tests/core-evidence.test.ts) and [proposal tests](../tests/core-review.test.ts) exercise archived and previously captured evidence, signed byte integrity, recipient counts, precision, mismatches and malformed cases. [RPC tests](../tests/rpc.test.ts) inject a transport and validate fallback and stale evidence handling. [Agent tests](../tests/agent.test.ts) use real loopback HTTP with substitute child and HTML reads.
- The loopback control previously reentered its command-line path in a test worker. A failed run showed the guard denying that duplicate connection. The command-line path now runs only on the main thread. The guard stayed enabled for the worker. Eight consecutive isolated reruns passed before the full suite.
- [Transport tests](../tests/transport.test.ts) check the method allowlist, startup deadline, loopback socket controls and reporting. [Isolation controls](../tests/isolation.test.ts) exercise both RPC shapes and intentionally altered traces. No live BSC fixture is created by the default suite.
- [Browser tests](../tests/review.spec.ts) serve the production UI and static bundle. They exercise the offline file with networking disabled, both synthetic changes, exact wallet highlights, keyboard focus, Escape, visible controls, CSV and proposal errors, one base unit, exports, cancellation, simultaneous completion and denied storage. Deterministic review cases intercept the loopback route with saved public A and a test timestamp. They never qualify as live proofs.
- [Approval preview tests](../tests/preview.spec.ts) check a one-base-unit edit and the exact total, a 500-row CSV at 360 pixels and correction of invalid uploads in place.
- [Durability tests](../tests/durability.spec.ts) restart Chrome with a temporary persistent profile. They confirm the saved ID reopens, a new review is held, a prior success disappears on a failed lookup and stale results cannot be completed. The first deeply nested Windows test profile could not write IndexedDB. The app withheld completion. A shorter test-only profile path allowed the restart test to pass.
- The production UI was inspected at 1440, 1280, 1024, 768, 620, 390 and 360 CSS pixels. Automated reflow checks also cover 640 and 320, doubled pixel density and Chromium's 2× visual viewport zoom. The suite tests reduced motion, all visible control heights on the recorded review, and the status live region. Automated axe WCAG A/AA checks cover four desktop and four mobile states plus the standalone setup and review guides at 320 CSS pixels. An earlier scan caught low contrast during the form entrance. The page now enters at full opacity. The 320-pixel scan also caught a mismatch between the shortened All filter and its spoken name. The button now uses its visible text as the accessible name. Human screen-reader testing, additional browser engines and a complete accessibility audit remain unverified.

Search is case-insensitive across complete addresses and references. Filters change the visible rows and the detail panel navigation. Totals and CSV exports include the full list. The [amount exception view](screens/issues.png), [local approval preview](screens/form.png) and [character comparison](screens/detailmobile.png) show these controls.

Inspect [the matched statement](screens/match-1440.png), [the synthetic wallet substitution](screens/changed-1280.png) and [the mobile hold](screens/changed-360.png). For new screen captures, start the production agent and run `node scripts/screens.ts` from a second terminal. Screens go to the ignored `test-results/screens` folder.

An earlier [offline layout pass](../reports/layout.json) captured 157 states across 320, 360, 620 and 1366 CSS pixels. The checks found no horizontal overflow in the document or dialogs and no visible buttons shorter than 44 CSS pixels. The harness intercepted every verification request locally and labeled the replayed states. This pass preceded the final search field and form spacing adjustments. The production screenshot script checked the search hint at seven widths from 360 to 1440 pixels on both matched and changed lists. The [receipt](screens/receipt.png) and [routing report](screens/route.png) show the evidence drawers.

## Mobile review

The [touch tests](../tests/mobile.spec.ts) cover opening and clearing search, combining filters, finding the first match from deep in a 114-row list, swiping a filtered list and tapping Close immediately afterward. They exercise vertical scrolling, address selection, rotation with an expanded disclosure, a 64-character reference alongside an 18-decimal amount and tracing the recorded failure in session 06.

The earlier [mobile layout review](../reports/mobile.json) uses Chrome touch emulation in portrait, landscape and tablet sizes. A local harness serves the production assets from memory. It intercepts every verification request, including cancellations, interruptions and replays of fixture A. Those screens only test how the UI responds. The harness made no live network measurements. The [recorded example](screens/phone.png), [recipient detail](screens/phone-wallet.png), [CSV preview](screens/phone-form.png) and [session trace](screens/phone-route.png) can be inspected independently.

Across 264 captures at 320, 360, 390, 568 and 768 CSS pixels, the harness found no horizontal document or dialog overflow, reference collisions or measured touch targets under 44 × 44 CSS pixels. The [landscape comparison](screens/phone-landscape.png) keeps both wallet copy controls visible. In that earlier build, a long-value case at 568 × 320 required further scrolling when the expanded disclosure passed behind the bottom navigation. The report separates those observations from clipping flags on intentionally hidden content.

For a small-screen check, open **Change one recipient**, tap **P002** and compare the highlighted digits. Open **Amounts in base units**, then rotate the phone and step through the recipients. Tap **Exceptions** after closing the panel. In a long list the toolbar stays available as you scroll. Use the magnifying glass to find a reference, then close search to restore the list. Phone hardware, Safari and the behavior of native on-screen keyboards still need device testing.

## First-time review

The [first-visit tests](../tests/journey.spec.ts) check the separate setup and practice guides, their narrow-screen accessibility, copying a full hash after clipboard denial, CSV scope under a filter, tracing a session with the keyboard, correcting a proposal and clearing a previously entered hash. They do not submit a live verification. A first restart check exceeded its 90-second timeout. The unchanged test passed in isolation in 7.3 seconds. It saved a decision, relaunched Chrome with the same temporary profile, checked the saved ID and verified that a second review could not claim the same transfers. The complete suite then passed on the final build.

The [25 December desktop and mobile walkthrough](../reports/windows-2026-12-25/journey.json) covers 1366 × 768, 1024 × 768, 390 × 844, 320 × 640 and 568 × 320 in Chrome. Its 324 captures include multiple scroll positions. Across five runs, 50 files downloaded, including the complete four-row CSV with an exception filter active. The harness found no horizontal page or panel overflow, undersized buttons or overlapping labels. It flagged one partially visible disclosure at the bottom edge of the 390 × 844 viewport during a mid-panel scroll. The next scroll position exposed it fully. The [touch regression](../tests/mobile.spec.ts) passed after scrolling the control into view, testing its center and tapping to collapse and reopen the block details. These checks caught narrow desktop session buttons and a landscape disclosure behind the footer on an earlier build. The final report panel reserves room for the controls and the landscape view pairs base-unit values with their labels.

The walkthrough opened the standalone page and served the built review screens in memory. It intercepted all 20 verification requests and used saved evidence and synthetic timing values to exercise the interface. These cases provide no new network measurements. The report includes SHA-256 hashes for the checked HTML, CSS and JavaScript.

## Interaction checks

The [motion cases](../tests/motion.spec.ts) exercise rapid switches between example lists, the selected indicator at six widths, Escape during an interrupted drawer entrance and clicking the backdrop above a recipient. The keyboard case opens a long disclosure, changes recipient, checks that scrolling resets and verifies focus at both ends of the list. The copy case substitutes clipboard responses to check both success and denial without writing to the system clipboard. It also checks that tracing a failed session highlights its explanation.

The reduced-motion case listens for CSS transition and animation events from page load through the mobile menu, local history, verification and cancellation. It holds a verification request inside the browser test. No live lookup is needed for this check.

For a manual check, choose **Change one recipient** and open **P002**. Step forward and back, expand **Amounts in base units**, and press Escape. The drawer returns focus to the row that opened it. Switch between **All recipients** and **Exceptions**, then restore the original list. The amount and controls should stay in place. With reduced motion enabled, these changes should appear immediately. On browsers without animated native disclosures, the details still open and close directly.

## Review interface

The statement dates the recorded example using the transaction timestamp in UTC. Each row pairs approved and actual wallets, with a separate amount column for each. On phones, the values stack under each reference. Inspect any row to see complete addresses, highlighted differences, the log index and exact amounts. The comparison uses the entire address. Positive differences indicate excess payments. Arrow keys move through the current filtered set.

The [Modern Treasury design review](https://www.moderntreasury.com/journal/behind-the-scenes-designing-our-new-ui) informed the paired comparison and the separation between the workspace navigation and the statement. [Mercury’s transaction controls](https://mercury.com/blog/updated-transactions-page) informed the search and filtering workflow. Closeout pairs a green payment note with the decision. The note’s engraved pattern is decorative. It has no role in verification. Newsreader sets the wordmark and verdict, Inter sets labels and IBM Plex Mono distinguishes wallet addresses. The app bundles the fonts locally. Rows with discrepancies come first and carry both an amber highlight and a written reason.

## Separate opt-in network checks

The [independent run](../reports/windows-2026-12-25/independent.ndjson) used real Nym reads for public D before and after a browser restart. One attempt returned Unconfirmed. The explicit retry held the duplicate.

The [release audit](audit.md) separates the latest run from earlier captures. Use `npm run live:browser -- --full` for the extended sequence with proposal, two mismatches, interruption, retry, explicit completion, reopen, reuse and cancellation. This command owns port 43156 for the duration of the test. The test uses a temporary browser profile and a disposable job process. The agent sends only public example A to the protected worker.

Run `npm run live -- A B C D` to retrieve the four public fixtures. Use `npm run isolation` for the pair of real checks. Use `npm run live:browser` with the production build and port 43156 free to interrupt an actual pending RPC. Add `-- --headed` to watch. The benchmark command `npm run diagnose` includes a separate direct control for a fixed public transaction. The [routing report](transport.md) covers explicit consent boundaries, observer coverage and timings. Preserve the recorded JSON if you need the original measurements, since reruns update reports.

The [live demo capture](../reports/ui-capture.json) used public example A. An explicit cancellation left the review unconfirmed. The successful retry took 60,357 ms in the capture browser. The live recording preceded the desktop search field adjustment and the later motion pass. The separate short motion preview uses the offline example and makes no live verification claim. The agent measured 39,525 ms including 18,273 ms of setup. All eight RPC calls succeeded. The driver verified the downloaded evidence and signature and reopened the saved review. The browser sent two hash-only requests to the local agent and observed zero external browser requests. This observation covers the browser, while the agent made its own network connections.

The [original browser diagnostic](../reports/browser-live.json) and an [earlier video take](../reports/video-take.json) are distinct runs. Both deliberately terminated a pending worker call, displayed Unconfirmed, required an explicit Nym retry and reopened a completed practice decision. The latter included the reconstructed pre-sign proposal. Its agent reported 33,087 ms and the end-to-end retry took 34,595 ms. The original timing belongs to that earlier run.

A [third live browser run](../reports/clean-browser.json) used an earlier clean installation and production bundle. It displayed Unconfirmed after 8,100 ms including setup. A deliberate retry completed the verification in 28,664 ms. The harness confirmed two hash-only POSTs, zero external page requests, a reverified download, explicit completion and reopening.
