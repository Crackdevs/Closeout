# Scope and evidence sources

Checked 25 December 2026 UTC. These links are for independent research. Opening a link contacts an external host and may disclose your address and the selected page. The application does not need the explorer or source registry.

## Sponsor requirements

The event schedule was rechecked on 27 December 2026 UTC. The submission close in the page data was unchanged.

The [HackQuest event page](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) lists **15 January 2027 at 23:59 UTC** as the close of submissions. The schedule in its page data uses `submissionClose = 2027-01-15T23:59:00.000Z`. The Nym section lists no earlier deadline. Check again before publishing.

The Nym weights and requirements agreed with the project brief on the date checked. Judges assess routing coverage (30%), evidence in the report (25%), an end-to-end BNB Chain application (25%) and use of its stack (20%). Supply links to the repository, website, X introduction and video pitch. Include the Nym report with the entry.

| Primary reference | Design consequence |
| --- | --- |
| [Nym routing report](https://nym.com/docs/developers/routing-report) | Account for every destination, compare the same echo service, check bypasses and measure at least three equivalent flows. Report setup separately and mark gaps in visibility. |
| [Nym browser routing](https://nym.com/docs/developers/browser-routing) | Restrict browser connections and self-host assets. Test more than calls to JavaScript fetch. |
| [Nym mix-fetch](https://nym.com/docs/developers/mix-fetch) | Use the SDK in Node for protected HTTP requests. The entry gateway WebSocket is a separate connection. |
| [Nym integration planning](https://nym.com/docs/developers/integrating) | Budget for cold setup and stalled calls. A route failure leaves the payment unconfirmed. |
| [BSC APIs](https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/bsc-api-list/) | BSC offers a combined transaction and receipt method plus the finalized block tag. Provider support must be checked during the run. |
| [BSC settlement guidance](https://www.bnbchain.org/en/blog/what-sub-second-finality-means-for-bsc-settlement) | A successful receipt alone does not establish finality. Wait for a finalized height covering the canonical inclusion block. |

## Contract identification

We downloaded the two chain 56 Sourcify records below over HTTPS and inspected the ABI, compiler data, Solidity, proxy fields and deployed bytes. Sourcify reports `match` for creation and runtime and `isProxy: false` for each. For both records we verified the source digest against the source entry in the compiler metadata and compared recompiled and deployed bytes up to the reported CBOR metadata offset. The trailing metadata differs. The pins hash **all deployed bytes**, including this metadata. This uses Sourcify's compilation records and trusts their association with the addresses. It is distinct from a live chain read.

| Evidence | Disperse | BEP20USDT |
| --- | --- | --- |
| Contract | [0xd152f549545093347a162dce210e7293f1452150](https://sourcify.dev/server/v2/contract/56/0xd152f549545093347a162dce210e7293f1452150?fields=all) | [0x55d398326f99059ff775485246999027b3197955](https://sourcify.dev/server/v2/contract/56/0x55d398326f99059ff775485246999027b3197955?fields=all) |
| Match ID | 52034560 | 1124804 |
| Deployment block | 460272 | 176416 |
| Solidity compiler | 0.4.25+commit.59dbf8f1 | 0.5.16+commit.9c3226ce |
| Runtime bytes | 1780 | 4413 |
| Metadata offset | 1737 | 4361 |
| Test vector | [disperse.hex](../tests/data/disperse.hex) | [token.hex](../tests/data/token.hex) |

The test vectors are public chain data from each record's `runtimeBytecode.onchainBytecode`. These third-party contract bytes are provided for identification and remain separate from the original Closeout source license. No deployment is needed. Both contracts in all four [Nym captures](../fixtures/) matched the test vectors byte for byte. All four calldata digests matched the independent references below. The contract code queries used the latest state, so this comparison cannot independently establish the state at the historical block.

With dependencies installed, run the following from the repository root in PowerShell to verify the stored bytes against [the pins](../core/pins.ts).

```powershell
@'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { keccak256, toFunctionSelector } from 'viem'
import { DISPERSE_CODE_HASH, TOKEN_CODE_HASH } from './core/pins.ts'
const references = readFileSync('docs/sources.md', 'utf8')
for (const [name, expected] of [['disperse', DISPERSE_CODE_HASH], ['token', TOKEN_CODE_HASH]]) {
  const raw = readFileSync('tests/data/' + name + '.hex', 'utf8').trim()
  assert.equal(keccak256(raw), expected)
  console.log(name, (raw.length - 2) / 2, 'bytes', expected)
}
assert.equal(toFunctionSelector('disperseToken(address,address[],uint256[])'), '0xc73a2d60')
for (const id of ['A', 'B', 'C', 'D']) {
  const capture = JSON.parse(readFileSync('fixtures/' + id + '.nym.json', 'utf8'))
  assert.equal(keccak256(capture.disperseCode), DISPERSE_CODE_HASH)
  assert.equal(keccak256(capture.tokenCode), TOKEN_CODE_HASH)
  const inputDigest = keccak256(capture.txData.input)
  assert(references.includes('| ' + id + ' | `' + inputDigest + '` |'))
  console.log(id, inputDigest)
}
'@ | node --input-type=module
```

The supported nonpayable method accepts a token, a wallet array and a uint256 array. It pulls the sum into Disperse using `transferFrom`, then calls `transfer` per entry. The simple variant uses separate pulls and selector `0x51ba162c`. The native variant uses `0xe63d38ed`. Both are outside this accounting model.

The token constructor sets 18 decimal places and the symbol USDT. The explorer also uses BSC-USD. Contract identity takes precedence over either label. The token's `transferFrom` performs the transfer and updates the remaining allowance, emitting Transfer and Approval respectively. Both events index two addresses and encode one uint256 in data. The allowance is not a payment. No value, issuer or backing guarantee follows from these checks.

## Public examples

For B, C and D we independently decoded the raw input hex shown in indexed BscScan transaction pages with viem and summed the uint256 array in base units. D was selected by searching the public contract and token addresses for an additional distribution. The explorer pages are discovery references only. A uses the supplied archive. Live RPC retrieval and timing results belong in the routing report. An input cannot establish execution, finality or approval.

| Public transaction | Transfer entries | Distinct payees | Token units in input |
| --- | ---: | ---: | ---: |
| [A](https://bscscan.com/tx/0xf937c869b39e890736952b3a2e3610cdd5cf6517cd0caa0106c901f1fbf5229b) | 4 | 4 | 380 |
| [B](https://bscscan.com/tx/0xd4e63df2960795e470178747d880622dc825a9c2f886250c093b88c49d95dc40) | 3 | 3 | 212.013888888888888889 |
| [C](https://bscscan.com/tx/0x3eb7eb92f17eb110c0cb231dccd073a7595fe5af2baa73bee9111073e2aff874) | 9 | 3 | 1008.037491255000010451 |
| [D](https://bscscan.com/tx/0x1c79d1b6de68ca19ffe3b044dd42496c7b7aded8c4d2bcdccdbdf56c52f28725) | 2 | 2 | 461.574883449883449884 |

C uses one wallet seven times. Treat each on-chain movement separately and hold ambiguous local matches. Repeated transfers alone do not establish a mistake by the sender.

To reproduce the input check, compare `keccak256(txData.input)` on the full hex including the selector.

| Example | Digest |
| --- | --- |
| A | `0xfb2f0c5ed2c9485c0cbd7cef57b79e50cb155635df6aec5b98e2184776c17d08` |
| B | `0x0a2b77b979cabdac824dd16e7d8d588f8bc0119bfebf0d28bd509cbd81428527` |
| C | `0x5bd50e1ee49531ac3f20e138d316270eb771d85239a464de097de75446b9a0e8` |
| D | `0xffb70c91d7de01fcbe65233d3cecfac7b346910dacb1a551d1b7d6877cc6eb62` |
