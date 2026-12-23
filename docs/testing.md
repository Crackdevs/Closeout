# Validation and reproduction

## Local release check

On 23 December 2026, a separate clean directory received the pinned npm lock and package manifest. npm 11.6.2 installed 54 packages with `npm ci --no-audit --no-fund --prefer-offline`. The application source was copied into that clean directory. Browser checks used the running local production server and a separate clean static preview. The [machine-readable run](../reports/validation.json) records the Node version, platform, times, exit codes and test counts. All seven commands passed on Windows 11 with Node 24.24.0. The release comparison found identical standalone files and the regenerated examples matched their bundled counterparts.

| Check | Result |
| --- | --- |
| Biome and strict TypeScript | Passed |
| Node tests | 88 passed, no skips |
| Offline verification | Archive A reproduces four transfers and 380 total |
| Vite production build and single-file export | Passed |
| Playwright with Chrome | 23 passed including keyboard return, filtered search, exact preview, accessibility, storage and offline cases |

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

The [CI definition](../.github/workflows/check.yml) targets Windows and Ubuntu. Hosted CI has not run. Vite reports a module directive warning for Lucide's React client components. The application only renders on the client. Both the production bundle and the offline page were exercised. Chrome's test runner can also report a conflicting terminal color setting.

## What these checks establish

- The [financial tests](../tests/core-evidence.test.ts) and [proposal tests](../tests/core-review.test.ts) exercise archived and previously captured evidence, signed byte integrity, recipient counts, precision, mismatches and malformed cases. [RPC tests](../tests/rpc.test.ts) inject a transport and validate fallback and stale evidence handling. [Agent tests](../tests/agent.test.ts) use real loopback HTTP with substitute child and HTML reads.
- [Transport tests](../tests/transport.test.ts) check the method allowlist, startup deadline, loopback socket controls and reporting. [Isolation controls](../tests/isolation.test.ts) exercise both RPC shapes and intentionally altered traces. No live BSC fixture is created by the default suite.
- [Browser tests](../tests/review.spec.ts) serve the production UI and static bundle. They exercise the offline file with networking disabled, both synthetic changes, exact wallet highlights, keyboard focus, Escape, visible controls, CSV and proposal errors, one base unit, exports, cancellation, simultaneous completion and denied storage. Deterministic review cases intercept the loopback route with saved public A and a test timestamp. They never qualify as live proofs.
- [Durability tests](../tests/durability.spec.ts) restart Chrome with a temporary persistent profile. They confirm the saved ID reopens, a new review is held, a prior success disappears on a failed lookup and stale results cannot be completed. The first deeply nested Windows test profile could not write IndexedDB. The app withheld completion. A shorter test-only profile path allowed the restart test to pass.
- The production UI was inspected at 1440, 1280, 1024, 768, 390 and 360 CSS pixels. Automated reflow checks also cover 640 and 320, doubled pixel density and Chromium's 2× visual viewport zoom. The suite tests reduced motion, all visible control heights on the recorded review, and the status live region. Automated axe WCAG A/AA checks found no violations on the four tested surfaces. Human screen-reader testing, additional browser engines and a complete accessibility audit remain unverified.

Search is case-insensitive across complete addresses and references. Filters change the visible rows and the detail panel navigation. Totals and CSV exports include the full list. The [amount exception view](screens/issues.png), [local approval preview](screens/form.png) and [character comparison](screens/detailmobile.png) show these controls.

Inspect [the matched statement](screens/match-1440.png), [the synthetic wallet substitution](screens/changed-1280.png) and [the mobile hold](screens/changed-360.png). For new screen captures, start the production agent and run `node scripts/screens.ts` from a second terminal. Screens go to the ignored `test-results/screens` folder.

## Review interface

The review places the approved and paid wallets on the same line. At phone widths the same fields form two labeled lines under each reference. Select a row to see complete addresses, highlighted hex digits, the event index and the exact amount difference. The wallet symbols are visual aids derived locally from the address. Different addresses can share a symbol. Only the full address comparison determines the result.

The [Modern Treasury design review](https://www.moderntreasury.com/journal/behind-the-scenes-designing-our-new-ui) informed the paired comparison and the separation between the workspace navigation and the statement. [Mercury’s transaction controls](https://mercury.com/blog/updated-transactions-page) informed the search and filtering workflow. Closeout uses its own angular C, navy navigation, cobalt actions and locally loaded type. A hold appears first with text, an alert icon and an amber background. No third-party design service runs in the application.

## Separate opt-in network checks

Run `npm run live -- A B C D` to retrieve the four public fixtures. Use `npm run isolation` for the pair of real checks. Use `npm run live:browser` with the production build and port 43156 free to interrupt an actual pending RPC. Add `-- --headed` to watch. The benchmark command `npm run diagnose` includes a separate direct control for a fixed public transaction. The [routing report](transport.md) covers explicit consent boundaries, observer coverage and timings. Preserve the recorded JSON if you need the original measurements, since reruns update reports.

The [current demo capture](../reports/ui-capture.json) used public example A. An explicit cancellation left the review unconfirmed. The successful retry took 29,122 ms end to end. The agent measured 22,782 ms including 8,863 ms of setup. The driver verified the downloaded evidence and signature and reopened the saved review. The browser sent two hash-only requests to the local agent and observed zero external browser requests. This observation covers the browser, while the agent made its own network connections. The clip predates the approval file preview and compact tablet layout.

The [original browser diagnostic](../reports/browser-live.json) and an [earlier video take](../reports/video-take.json) are distinct runs. Both deliberately terminated a pending worker call, displayed Unconfirmed, required an explicit Nym retry and reopened a completed practice decision. The latter included the reconstructed pre-sign proposal. Its agent reported 33,087 ms and the end-to-end retry took 34,595 ms. The original timing belongs to that earlier run.

A [third live browser run](../reports/clean-browser.json) used the clean installation and final production bundle. It displayed Unconfirmed after 8,100 ms including setup. A deliberate retry completed the verification in 28,664 ms. The harness confirmed two hash-only POSTs, zero external page requests, a reverified download, explicit completion and reopening.
