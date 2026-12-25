# Reviewing a payment

A finance reviewer needs an independently approved list. A list reconstructed from a transaction can demonstrate the comparison, but cannot establish what the business authorized. Closeout never requests a key, signs, sends, authorizes or recommends repeating a payment.

## Reproduce the example

Run the following from the project directory after installing dependencies.

```powershell
node scripts/offline.ts
node scripts/offline.ts fixtures/A.json public/examples/changed.csv
node scripts/offline.ts fixtures/A.json public/examples/swapped.csv
node scripts/offline.ts fixtures/C.nym.json
```

Only the first invocation uses the sample approval list by default. Commands two and three should end with a hold and a nonzero exit code. All four are offline replays, including the previously captured Nym response. They make no event claims. Do not share command output for private reviews.

To recheck a downloaded evidence file, pass its path as the first argument and an optional CSV as the second. The CLI accepts raw JSON evidence or an object containing `evidence` alongside route statistics. Replaying a file cannot establish which network route produced it.

The supplied archive has four outgoing transfers at indexes 217 through 220 for 120, 50, 190 and 20 tokens. The 380-token funding transfer at 215 moved the same money into Disperse. Adding both legs would count 760. The Approval at 216 changes the payer's remaining allowance, so its value contributes zero to payouts. The example's funding minus the recipient total is zero.

Run `node scripts/samples.ts` to reconstruct [the sample inputs](../public/examples/) from signed fixture A. The generator replaces these five bundled files. The changed list substitutes a synthetic expected address for P002. The swapped list exchanges P001 and P002 amounts. Neither change touches the public evidence or implies wrongdoing.

## Approval format

Use UTF-8 CSV without a byte order mark. Use LF or CRLF line endings. Each input file is limited to 128 KiB. The first line is the exact header. Supply 1–500 data rows and at most one final newline.

```csv
reference,recipient,amount
P001,0xca514fd85e377135f0c44a48d754512267b1de63,120
```

- A reference starts with an ASCII letter or digit. Up to 63 further characters may include letters, digits, underscores, dots or hyphens. References must be distinct ignoring case.
- Use one nonzero address per wallet, including the `0x` prefix and 40 hex digits. Mixed-case addresses must have a valid checksum. The comparison uses every digit after normalization.
- Amounts are positive ordinary decimals with 0–18 fractional places. Use a dot and no separators, leading zeroes, signs, whitespace or exponents. The maximum combined value in base units is 2²⁵⁶ − 1. The parser right-pads the fraction and constructs a bigint directly. One base unit is 0.000000000000000001.
- Never use an exported comparison as the next approval file. The export can contain private references and discrepancies. It quotes fields and escapes spreadsheet formulas. Import numeric strings as text when using a spreadsheet to avoid losing digits.

Closeout matches by wallet independently of CSV order. A sole missing wallet and sole unexpected wallet share a row to help the reviewer see the change. This pairing cannot establish why the payment differs. Multiple unmatched wallets appear separately. A repeated on-chain wallet can be verified as several separate movements, but matching holds because one reference per wallet cannot unambiguously identify those payments. Public fixture C demonstrates this distinction.

## Before signing

Open [the reconstructed proposal](../public/examples/proposal.json) locally. The illustrative expected payer is `0x1ee89bdd114394b82a1b4aa54cf16410f914033b`. For real reviews take that address from an independent source. Copying it from an untrusted proposal defeats the check.

Supply one flat JSON object with exactly `chainId`, `from`, `to`, `nonce`, `value` and `data`. Optional integer fields are `gas`, `gasPrice`, `maxFeePerGas` and `maxPriorityFeePerGas`. Use canonical 0x hex quantities, unsigned decimal strings or safe unsigned JSON integers. Duplicate keys, escapes, extra fields and fractional or exponent notation are rejected. No transaction signatures or access lists belong in this file.

The comparison covers the direct payment intent. The local binding is Keccak-256 of the UTF-8 JSON array containing the version string `closeout/1`, chain string `56`, normalized payer, normalized Disperse address, decimal nonce string, value string `0` and canonical lowercase calldata. Two equivalent encodings of the same numeric fields bind identically. Any changed payment field, including a different calldata ordering, requires fresh proposal review. Fee values and gas limits may change. Fee reasonableness, cost limits, execution success and signing safety are outside this check.

## After execution

1. Require the requested transaction on chain 56, matching transaction and receipt fields, a canonical block position, a covering finalized height and success. A finalized block at the same height must have the same hash. A fresh run applies the timestamp check in the network reader. Replaying an old capture verifies the recorded evidence only.
2. Support ordinary EIP-155 legacy and type 1 or 2 transactions with no delegated authorization or nonempty access list. The nonce must fit the serializer's safe integer range. Reconstruct the signed bytes, recompute the transaction hash and recover the sender in the agent and offline CLI. The browser rechecks the signed hash. A recorded summary substitutes only for the archived inclusion and finality checks.
3. Check zero native value and the exact [contracts and method](sources.md). Validate ABI offsets and equal bounded lengths, then decode and re-encode the entire call. Reject malformed padding, extra bytes, unknown assets and unsupported methods. Check the live payer has empty code, compare both full runtime bytecode hashes with the verified pins and require the raw decimals response to encode 18.
4. Bind every log to its transaction, block, token emitter and index. Validate topic count, signature, padded addresses, 32-byte data and removal flag. Classify by signature and direction before ordering. The pinned code requires a funding transfer, its allowance update, then contiguous outgoing events in call order. Require each amount and destination, the aggregate, and exactly one funding leg. A missing, duplicated, reordered or unexplained event prevents completion.
5. Compare the independent list locally and check any bound proposal. Without a proposal the proposal check remains unverified. Only explicit review completion should claim the outgoing event indexes in the browser ledger.

The receipt bloom is recomputed from event emitters and indexed topics using the [BSC client algorithm](https://github.com/bnb-chain/bsc/blob/master/core/types/bloom9.go). This detects inconsistencies in the supplied logs. It cannot authenticate them by itself. The mined fee must agree with the receipt and respect the signed [type 2 fee limits](https://eips.ethereum.org/EIPS/eip-1559) where applicable. Conflicting payment timestamps, repeated transaction hashes in the block or a finalized timestamp earlier than inclusion prevent a positive verdict.

A fresh check compares the finalized time to the device clock again after the metadata reads. The browser checks that the agent finished within 30 seconds of delivery and limits completion to the earlier of the finalized head or local proof reaching 180 seconds of age. Reopening, returning to a suspended review and clicking Complete all have distinct checks. The history entry records the earlier decision. It is never a new RPC verification. A single IndexedDB write transaction checks all prior claims for the same chain and hash, then records each outgoing event and the review. Shifting all log indexes cannot bypass a previous claim.

The HTTPS RPC provider supplies the canonical block, receipt contents and finalized head. This is a consistency check against one provider. It does not validate consensus, Merkle inclusion proofs or historical contract state. The code and decimals checks use latest state because historical state can be pruned. A recently delegated payer can be excluded despite originally being an ordinary account. The signed hash and sender checks do not authenticate a provider's receipt. An unavailable result is unconfirmed and says nothing about whether money needs to move.
