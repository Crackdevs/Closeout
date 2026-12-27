# Closeout · Nym routing report

Start with the [two-environment audit](audit.md) and [combined data](../reports/acceptance.json) for the latest Linux and Windows results. The [Windows release audit](windows-audit.md) and [25 December data](../reports/windows-2026-12-25/acceptance.json) are preserved. The recorded walkthrough preserves the earlier measurements described below.

## Recorded benchmark · 23 December 2026

**Eight of ten fresh sessions completed all six timed checks.** All eight also reached the same public IP echo service through Nym. Each address differed from the direct control and was listed for a Nym IP packet router. One other tunnel timed out during finality. One failed to start. The protected observers saw **zero direct RPC attempts** in these trials, including four interruptions of outstanding SDK calls.

[Raw redacted samples](../reports/routing.json) · [Socket controls](../reports/controls.json) · [Agent checks and Windows samples](../reports/job.ndjson) · [Roster comparison](isolation.md) · [Production fixture retrievals](../reports/retrieval.ndjson)

Measured 23 December 2026, 20:12:28–20:16:38 UTC on one Windows x64 host, build 10.0.26300, Node 24.24.0, `@nymproject/mix-fetch` 3.1.2. These timings come from this checkout's development run. The parameter allowlist and job-process guard were tightened during development. The subsequent fork tests below exercise the protected agent with those changes. That December 23 run used Windows alone. The [new Linux measurements](audit.md) are a separate run.

## 1 · Where traffic goes

| Action | Route and destination | Visibility and purpose |
| --- | --- | --- |
| Open recorded example | Browser to static origin for HTML, JS, CSS, fonts, icons and requested downloads | The host can see the visit, source network address and asset requests. The public example is bundled. The site needs no RPC, external fonts, wallet, analytics, explorer or live API. |
| Work locally | Browser to the fixed loopback agent, then process IPC and a worker thread | Only a public transaction hash is submitted as business input. The browser keeps the CSV, unsigned proposal, expected payer and local comparison. The session header authenticates the loopback request. |
| Bootstrap | Direct TLS to `validator.nymtech.net:443` | Nym API needs the client's source address for topology and gateway discovery. It receives no application RPC payload from Closeout. |
| Gateway and cover traffic | Direct WSS to an SDK-selected entry gateway on its advertised port | Carries mix packets. The entry can see client address, timing and traffic volume. Closeout keeps the SDK's cover and Poisson traffic settings. There is no application RPC WebSocket. |
| Resolve addresses | OS resolver for direct bootstrap hosts. SDK DNS-over-HTTPS inside Nym for protected destinations | OS resolver can see bootstrap names. Nym documents Quad9, Cloudflare and Google as default resolver choices. The chosen resolver can see the RPC hostname and exit address. Resolver selection was not independently measured. |
| Fetch evidence | HTTPS inside Nym to `bsc-dataseed.bnbchain.org:443` | The exit forwards TLS traffic and sees destination addresses. The provider sees an exit address, timing, public hash, transaction, participants, block selectors, contract calls and headers. It is trusted for chain data. This does not conceal on-chain activity. |
| Missing combined RPC method | Same Nym tunnel and endpoint | Only JSON-RPC code `-32601` switches retrieval to separate transaction and receipt calls. A timeout or unavailable route never selects the direct baseline. |
| Diagnostic echo | Inside Nym to `api.ipify.org:443` and separately direct to the same service | Compares source addresses in memory. The echo service learns the address on each path. No payment hash is part of this request. |
| Direct control process | Explicit diagnostic only, HTTPS to BSC for fixed public A, the echo service, and the Nym directory | Measures the direct baseline and checks exit membership. Each service can see the operator's source address. The direct RPC sees public A. No interactive user input can select a hash or endpoint. |
| Development and tests | npm registry and optional Playwright browser downloads. Local Vite development can use a hot-reload socket. Socket canaries only contact loopback. | These are separate from serving the production bundle. Installation may disclose dependency names and address. Live diagnostics are opt-in. No third-party logs are uploaded by the app. |

The [worker](../network/transport-worker.ts) requires a ready SDK before and after reading the response. It sends only validated JSON-RPC methods to the fixed HTTPS destination, uses `redirect: 'error'`, matches response IDs, and rejects mixed error/result envelopes. The production route has no credentials or application tracking headers. The SDK supplies common browser-like defaults. Its WASM stack handles HTTPS certificate verification. The [retriever](../network/rpc.ts) checks the chain ID, combined BSC method, canonical and finalized blocks, code and token decimals. The caller separately verifies the signed transaction and reconciles the receipt. The network benchmark below measures constituent calls. Use the public-fixture retrievals and ledger tests for financial correctness.

## 2 · Source address comparison

The [direct child process](../network/diagnose-direct.ts) ran **after** all protected samples, with separate connection pools. The echo results were checked with Node's IP parser. The control supplied one direct address. All eight completed mixnet responses differed, and all eight matched the host addresses of entries with an IP packet router and `declared_role.exit_ipr` in the [public directory](https://validator.nymtech.net/api/v1/nym-nodes/described?per_page=1000). The directory returned 895 of 895 entries and 771 candidate addresses. The export contains booleans and counts only.

Directory membership supports the routing claim. The directory is maintained by Nym, addresses may be shared, and an echo through the same tunnel does not authenticate the exit used for each individual RPC. Neither the directory nor the observer excludes traffic correlation.

## 3 · Bypass, loss and recovery checks

The [observer](../network/observer.ts) subscribes to `net.client.socket` before SDK startup, counts the first connection attempt for each socket, and checks lookup events. Separate Undici and HTTP request channels also see requests on reused sockets. An additional UDP channel records Node datagram socket creation. The application runs each SDK instance in a fresh disposable worker. Direct fetch, WebSocket and socket guards allow the Nym bootstrap and established gateway destinations in that worker. The separate agent job blocks direct networking. No SDK logs or gateway hostnames are saved.

- Across ten starts, 50 TCP socket attempts were classified as 30 topology and 20 gateway attempts. Zero new sockets appeared in the active phase. The protected counters for direct DNS lookups, HTTP requests, TCP connections, unexpected TCP attempts, UDP sockets and blocked requests were all zero. The benchmark parent also recorded zero outbound events. The worker counted 80 SDK dispatches, comprising 72 RPC invocations and eight echoes.
- Four sessions (1, 3, 5 and 7) deliberately lost their worker while a fresh transaction read was outstanding. The test waits for a shared counter increment **after calling `mixFetch`**, then waits 150 ms and checks that the promise is still pending. It terminates the worker without a clean close. All four rejected with `Nym worker stopped`. This establishes an outstanding SDK call. The test cannot locate its last packet on the wire.
- Nine requests attempted after shutdown were refused. A 1 ms injected startup deadline produced zero dispatches. A separate established tunnel with a 100 ms request deadline timed out after one SDK dispatch. None of these paths issued a direct retry. A normal run calls `disconnectMixTunnel` before disposing of the worker. Cancellation cannot retract packets already sent.
- A loopback control produced two HTTP requests on one pooled TCP connection. Both the local server and observer counted them. A separate guarded worker refused three attempted direct paths (fetch, WebSocket and socket) with no additional connection to the server. The direct benchmark independently observed 80 BSC HTTP requests on ten TCP connections in its own workers.
- Three later checks of A in the actual forked job verified successfully. Each dispatched eight SDK calls. The parent job recorded no direct network events. The first Windows sampler could not load under Windows PowerShell, recorded as `windows: null`. A retry using PowerShell 7 collected eight established-connection snapshots for the job PID. Only remote ports 443 and 9001 appeared in the first two and only 9001 in the remaining six. No addresses or process IDs were exported.

**Limits.** These are process-level checks. JavaScript hooks cannot enforce an OS firewall, inspect another process's traffic or reliably see native bypasses, standalone OS DNS, QUIC or all UDP. The SDK runs its WASM in the observed Node worker. Newly added threads would need their own hooks. The gateway classification trusts the SDK's WSS selection at setup. Reuse of an allowed destination for an unrelated purpose may escape classification. Windows polling can miss short connections and ports alone cannot identify the remote service. Browser and local-list isolation are separate tests. There is no claim of anonymity against the host, a compromised device or a global observer.

### What the reviewer saw during a real interruption

The [Chrome result](../reports/browser-live.json) covers the production build served by the loopback agent on 23 December 2026 at 20:22 UTC. The [Playwright diagnostic](../scripts/live-browser.ts) launches an isolated browser profile and selects public A. For the first attempt only, it adds a [test preloader](../network/diagnose-interrupt.ts) to its own job. The preloader sees the worker's shared dispatch counter, waits 250 ms, checks that the first RPC has no reply and terminates the actual SDK worker. It does not supply a response or a verdict. There is no interruption endpoint in the application.

Chrome 159 showed **Unconfirmed** after 12,642 ms including setup. The completion control was absent. An explicit click on Retry through Nym opened a new session without the preloader. After 36,037 ms the page showed **Finalized and reconciled**. The diagnostic checked the downloaded evidence against A, including the transaction signature, four outgoing transfers and exact total of 380. It completed that review in the temporary profile and reopened the saved decision after reload. The browser observer counted exactly two hash-only loopback POSTs, no external page requests and no page errors. Browser events cannot see all traffic by the browser process itself.

## 4 · Latency

Median successful wall-clock time in milliseconds. Each cell includes successes over attempted measurements. The startup median excludes the failed setup.

| Flow | Nym first | Direct first | Nym repeat | Direct repeat |
| --- | ---: | ---: | ---: | ---: |
| Tunnel startup | 8,059 (9/10) | — | — | — |
| Transaction by hash | 7,916 (9/9) | 284.5 (10/10) | 923 (8/8) | 55 (10/10) |
| Receipt | 909 (9/9) | 57 (10/10) | 1,765.5 (8/8) | 53 (10/10) |
| Canonical inclusion and finalized head | 2,769.5 (8/9) | 115.5 (10/10) | 4,030 (8/8) | 112 (10/10) |

The [timing harness](../network/diagnose-flows.ts) uses public fixture A on both routes. Each fresh worker attempts a cold transaction read, receipt read and two sequential block calls, then repeats in order. Only the first transaction pays for an initial destination connection. Later requests can reuse connections. OS and provider caches may affect the result. Two independent Nym workers could run concurrently. Ten direct workers ran sequentially after protected tests, each with a fresh HTTP pool. Timings include response checks. The finalized height can move between requests.

**50 of 51 attempted mixnet flow measurements succeeded**, compared with 60 of 60 direct. Session 6 timed out in the two-call block check after 66,345 ms total, with a 45 s limit per RPC. Session 9 failed setup after 65,271 ms within a 90 s bound. Unattempted work after failure is excluded. This sample does not establish a service-level guarantee.

## Reproduce from the project root

The public example controls intentionally reveal the direct source address to their destinations. Run them separately from private reviews. Save a copy of the existing reports if you want to keep this capture. The benchmark and socket control commands replace their own JSON files. The agent check appends to the job log.

```powershell
node --test tests/transport.test.ts
node network/observer-control.ts
node network/diagnose.ts
node network/diagnose-job.ts --windows
npm run isolation
npm run live -- A B C D
```

For the browser interruption test, leave the local agent port free, then run `npm run build` and `node scripts/live-browser.ts`. It starts and closes its own server. Windows uses installed Chrome. The optional `--headed` flag displays the browser for a walkthrough. The test makes up to six explicit attempts if a live route fails. Its JSON records all tries. The measured run used headless Chrome.

PowerShell 7 and the Windows NetTCPIP module are needed only for the independent sampler. Omit `--windows` elsewhere. Check `complete`, individual sample outcomes, observer counts and the explicit control results before interpreting a new report. The benchmark writes interim snapshots as sessions finish. Elapsed time includes actual network delays.

Reference material reviewed 23 December 2026 includes Nym's [routing-report guide](https://nym.com/docs/developers/routing-report), [integration guidance](https://nym.com/docs/developers/integrating), [HTTPS behavior](https://nym.com/docs/developers/mix-fetch/guides), [resolver defaults](https://nym.com/docs/developers/mix-dns/guides) and [BNB Chain's RPC reference](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/bsc-api-list/).
