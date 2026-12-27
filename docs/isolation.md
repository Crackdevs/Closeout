# Does changing the approved list change the network request?

**Two live checks of public payment A produced identical RPC requests and different local decisions.** On 23 December 2026 the first synthetic list matched four payments. Replacing one approved wallet while preserving the 380-token total caused a hold on the second check. Neither decision completes or claims a ledger entry.

A [second measurement](../reports/windows-2026-12-25/acceptance.json) on 25 December repeated both lists against A. Both reads made eight dispatches. The finalized height changed, the request digests matched and the local wallet exception appeared only for the modified list.

The [Debian run](../reports/acceptance.json) on 27 December repeated the comparison. Both eight-request traces matched, including parameters. One list matched and the other produced a wallet hold. The finalized height changed and the worker recorded zero canary hits.

The [sanitized result](../reports/isolation.json) records one successful paired run, zero failed attempts and 16 calls through the official Nym SDK. The Windows x64 run used Node 24.24.0 and mix-fetch 3.1.2. Setup took 6,963 ms.

| Check | Time reading evidence | RPC calls | Local result |
| --- | ---: | ---: | --- |
| First read on the new tunnel | 17,872 ms | 8 | Match |
| Second read on the same tunnel | 23,093 ms | 8 | Hold for a wallet mismatch |

Both paths used the BSC combined method, two block reads, three code reads, a decimals call and the chain check. The finalized height moved between reads. The request still used the same `finalized` tag. No application response cache was used. SDK connection reuse and provider caching may affect timings. This single pair tests isolation. Use the separate routing benchmarks for latency comparisons.

## Reproduce

Run `npm run isolation` from the repository root for the opt-in live test. It accepts no input and reads only A through Nym. The script allows up to three attempts with a fresh tunnel for each. There is no direct RPC control in this command. The new report replaces `reports/isolation.json`. Inspect each attempt as well as the overall result.

Run `node --test tests/isolation.test.ts` without network access for the [offline controls](../tests/isolation.test.ts). These replay the saved A capture with a test clock set to its finalized header time. They exercise the combined method and the split-method path after a simulated method-unavailable response. Negative controls check that an injected private marker and an unknown field stop dispatch, and that a changed worker digest invalidates the comparison.

## How the live check works

1. The [diagnostic](../scripts/isolation.ts) reconstructs an illustrative CSV from archive A. It creates random references in memory and changes one wallet in a second copy. Both lists pass the production CSV parser and have identical base-unit totals.
2. For each control, the same [retrieval code](../network/rpc.ts) receives just the public transaction hash as its business input. The diagnostic checks outbound methods and parameters against an independent set of allowed requests for A. It rejects the CSV header, any generated label or the replacement address before dispatch. The production worker never receives these private markers.
3. In diagnostic mode the [SDK worker](../network/transport-worker.ts) rereads each serialized POST body passed to `mixFetch` and returns a SHA-256 digest of `JSON.stringify({method,params})`. This excludes the request ID and fixed JSON-RPC version. The script compares the ordered digests to the transport inputs and compares the normalized inputs byte for byte between runs. Each successful read also passes receipt, code, finality and signature checks before local matching.
4. The script checks the report data for markers and exports only aggregate decisions, mismatch categories, method names, counts, versions, times and connection statistics. No roster, generated reference, wallet, raw request or request digest appears in the report.

The main Node observer recorded no outbound TCP or HTTP activity. The worker observed three topology and two gateway connection attempts during setup, then zero new TCP sockets. It observed no direct protected HTTP, DNS or TCP events. The comparison covers the application's RPC payload at the SDK boundary. It cannot inspect traffic inside the remote provider, identify every operating-system resolver operation or rule out a compromised runtime. Browser-level isolation requires separate browser testing.
