# Closeout

**The payment succeeded. Did the right people get paid?**

A read-only contractor payout review for the BNB Privacy Hackathon, Nym track. Compare an independently approved CSV against an unsigned proposal or a finalized Disperse payment. The reviewer never connects a wallet. Only a public transaction hash goes to the local verification agent.

[**Open Closeout**](https://crackdevs.github.io/Closeout/) · [Release audit](docs/audit.md) · [Live measurements](reports/acceptance.json) · [Routing report](docs/transport.md) · [Judging guide](docs/judging.md) · [Financial checks](docs/accounting.md) · [Validation](docs/testing.md) · [Submission kit](docs/submission.md)

![Closeout recorded 380 USDT review with four matched payments](docs/screens/match-1440.png)

On 27 December the live browser verified the same payout on Debian and Windows. In the [new Linux run](docs/audit.md), 9 of 10 Nym sessions completed all timed flows. One lookup lost its route. Look at the [submission checklist](docs/submission.md) for evidence by judging criterion.

## Try it in a minute

Open the [recorded example](https://crackdevs.github.io/Closeout/) in a modern browser. For offline use, open **Closeout.html** from the release package or build it from source. [**Review guide**](docs/screens/guide.png) walks through the sample and offers practice files. [**How to run live**](docs/screens/setup.png) shows how to start the local agent from the source package. From source, `npm run build` creates `release/Closeout.html` and a static site under `dist/`. No installation is needed by a recipient of the HTML file.

1. The recorded statement shows 380 USDT and four matched recipients. Its approval list is illustrative. The original payer's records are unknown.
2. Choose **Change one recipient**. The total stays at 380. Inspect P002 to see which digits of the expected wallet differ and where 50 tokens went.
3. **Restore list**, then **Swap two amounts**. The total stays at 380. The two highlighted rows show P001 paid 70 USDT over the new approval and P002 paid 70 USDT short. Neither action changes the public transaction.
4. **View evidence** separates funding log 215, allowance update 216 and payments 217–220. **Nym routing report** shows measured results from a separate Windows run. A recording is never a fresh verification.

Choose **Exceptions** to isolate discrepancies. Press **Ctrl + /** to search by reference or full wallet address. In a recipient view, the left and right arrow keys follow the filtered list. Expand **Amounts in base units** for the exact values. A count above filtered results shows how many recipients are visible. Totals and exported CSV files include the full list. Keep exports private.

On a phone, tap the magnifying glass to search. Open a [recipient](docs/screens/phone-wallet.png) and use **Previous** and **Next**, or swipe sideways across the explanation. Addresses remain selectable. Open the menu for the [routing report](docs/screens/phone-route.png) and tap a session number to see its recorded setup time. The standalone page uses the recorded example. Live reviews require the local agent on the device running the browser.

[Desktop example](docs/screens/match-1440.png) · [Narrow pane](docs/screens/pane.png) · [Approval preview](docs/screens/local.png) · [Amount exceptions](docs/screens/issues.png) · [Mobile review](docs/screens/changed-360.png) · [Address details](docs/screens/detailmobile.png) · [Receipt](docs/screens/receipt.png) · [Routing report](docs/screens/route.png)

## Run the real agent on Windows

In **Start local review**, load an example or select a CSV to see each reference, wallet and amount before requesting evidence. Use **Edit CSV** to make corrections and **Preview** to check the revised total. When validation identifies an invalid CSV row, **Edit approval list** selects it for correction. If a transaction hash is malformed, **Edit transaction hash** returns you to that field. Field corrections are local. When checking an unsigned proposal, the form validates the expected payer, proposal and approval list in that order.

Use 64-bit Node 24.x, at least 24.2, with npm. Tested on Windows with Node 24.24.0 and npm 11.6.2. In PowerShell, from the source folder, run

```powershell
.\Start-Closeout.ps1
```

The launcher installs from the lockfile if needed and builds the UI. If local script execution is restricted, use the equivalent commands below in the same folder. No policy change is required.

```powershell
npm.cmd ci
npm.cmd start
```

Open [the loopback agent](http://127.0.0.1:43156). Keep that exact origin and browser profile for local history. Stop with Ctrl+C. Use **Start local review** → **Load example A** → **Verify through Nym**. Setup and eight reads can take tens of seconds. The service supports other valid public hashes in scope. Replace the sample list with independently approved details when checking real payments.

For a pre-sign review, select **Before signing**, supply the expected payer separately, the unsigned envelope and the CSV. Compare locally and choose **Save for payment review**. Continue in that review or reopen it from **Local history**. Saving the proposal clears any earlier hash. Paste the public hash after execution. A new review without a saved proposal is explicitly marked unverified for that step. Matching does not certify signing safety. See [file rules and examples](docs/accounting.md).

### Check the release evidence

Run `npm.cmd run build` and then `node scripts/check-release.ts` before refreshing any fixtures. This offline check compares the browser bundle, archived JSON, four captured payments, route counters and measured medians. The [cross-platform audit](docs/audit.md) compares live Linux and Windows runs and documents all retries. The [earlier Windows release](docs/windows-audit.md) remains available for comparison. The in-app report stays dated 23 December so the original recorded walkthrough remains reproducible.

### Run on Debian Linux

On Debian 13 x64, install Node 24.24.0 with npm. From the extracted source run `npm ci`, then `npm start`. Open [the local agent](http://127.0.0.1:43156) in a browser on that machine. For automated browser checks only, use `npx playwright install --with-deps chromium`. The [audit](docs/audit.md) explains how to separate recorded browser tests from live verification.

### Reproduce from a terminal

```powershell
npm.cmd run offline
npm.cmd run samples
npm.cmd run live -- A
npm.cmd run offline -- fixtures/B.nym.json
```

The first two commands work offline after installation. The live CLI restricts input to A, B, C and D, writes verified public evidence to `fixtures/*.nym.json` and appends timings to `reports/retrieval.ndjson`. The last command replays previously captured evidence. Keep raw business files out of the source tree. Use the local agent for other public hashes.

| Public fixture | Transfers | Recipient total | Observation |
| --- | ---: | ---: | --- |
| [A](fixtures/A.nym.json) | 4 | 380 | Embedded archive kept [separately](fixtures/A.json). Rechecked in Debian via Nym. |
| [B](fixtures/B.nym.json) | 3 | 212.013888888888888889 | Full Nym retrieval and verification |
| [C](fixtures/C.nym.json) | 9 | 1008.037491255000010451 | Three distinct wallets. Chain evidence verified, local attribution held. |
| [D](fixtures/D.nym.json) | 2 | 461.574883449883449884 | Independently located. The Debian CLI retried after one setup timeout. |

These are observations about public movements, never claims about real business approvals. [Source and code verification](docs/sources.md) documents the supported token, exact method and ABI.

## Trust and storage

Only direct zero-native-value calls to Disperse on BSC mainnet for the pinned 18-decimal token are supported. The agent checks the chain, signed bytes, recovered payer, receipt and canonical position, finalized head and current runtime code. One HTTPS RPC supplies chain data. No local consensus or historical state proof is claimed. A missing, conflicting or stale result cannot be completed. A route failure has no direct RPC fallback. Do not repeat a payment just because evidence is unavailable.

The browser holds raw files and comparison rows in memory. It saves a review ID, time and selected proposal fingerprint. **Complete review** atomically adds all approved event keys (chain, hash, log index), hash and count. Two tabs cannot both claim the same events. A stored result is historical. Reopening it does not save or reconstruct private rows. The recording makes no writes. The public A exercise uses its own practice database. Delete either history from its own section. Clearing browser data, eviction or profile loss removes reuse protection. Private windows can forget data on close. Another origin, browser or device has independent history. Client storage does not protect against local tampering or extensions.

The host can see the initial visit. Nym topology discovery and the gateway use direct connections. The exit sees destinations and traffic metadata. The RPC sees public data, timing and an exit address. Closeout does not hide on-chain participants. The [report](docs/transport.md) and [isolation test](docs/isolation.md) describe measurements, deliberate direct controls and blind spots. Exported comparisons may be sensitive.

## Distribution and troubleshooting

- GitHub Pages serves a separate `gh-pages` branch with the contents of `dist/` and a `.nojekyll` marker. Pushing source to `main` does not change this snapshot. The HTML sets a content security policy and disables referrers. Pages serves the sample `_headers` file as text, so its extra HTTP header rules are inactive on this host. Never expose the loopback server through a tunnel or public reverse proxy. Regenerate the offline file with `npm run build`.
- If port 43156 is occupied, stop the previous Closeout instance and retry. Avoid changing ports or replacing 127.0.0.1 with localhost. Reload after a server restart to renew the session. A second concurrent network job receives a busy response.
- For **Unconfirmed**, check the local clock, directory access, WSS entry connectivity and stable network access. Retry only through Nym. The finalized header must be within three minutes of the device clock. A result expires at the earlier of three minutes after the read or three minutes after that header's time.
- If IndexedDB is blocked or full, enable storage or free space before completing. Clearing history forfeits protection. If a wallet is repeated, request an independently attributable review. Never edit financial data just to obtain a match.
- Browser tests use installed Chrome on Windows and Playwright Chromium elsewhere. See [testing](docs/testing.md) for commands, the intentional interruption and separate diagnostic controls.

Original source is [MIT licensed](LICENSE). The app serves Newsreader, Inter and IBM Plex Mono locally under the SIL OFL. The UI uses Lucide icons and a custom Closeout mark. See [third-party notices](public/notices.txt) and [public chain data sources](docs/sources.md).
