# TAP draft: verifiable rulings for price calls

Status: draft, proposed by Receipts for the TapeOut community. Builds on TAP-02 (NAND and REF netlists).

## Why

Any app that settles a price prediction (signal groups, copy trading, prediction markets, trading competitions) has to answer two questions: did the call win, and by how much. Today each app answers them in its own Solidity, so users must read and trust that code.

This TAP fixes both answers as two public TapeOut circuits with a fixed input and output layout. An app that adopts it points at a processor and two circuit IDs, and anyone can re-run the same gates (on chain with `eval()`, or in a browser from the netlist) and get the same answer. Two apps that use the same circuits rule the same call the same way.

## Bit layout

All buses are unsigned, LSB first, as in TAP-02. Prices are `uint32` in the app's own fixed-point unit; the circuits never see decimals.

### Ruling circuit: 130 inputs, 2 outputs

| Bits | Name | Meaning |
|---|---|---|
| 0 | `valid` | 1 if the window has at least one price. If 0, the outputs are `win = 0, notLoss = 1` (open) |
| 1 | `long` | 1 for a long call, 0 for a short |
| 2–33 | `hi` | highest price seen in the window so far |
| 34–65 | `lo` | lowest price seen in the window so far |
| 66–97 | `target` | |
| 98–129 | `stop` | |

| Output | Meaning |
|---|---|
| bit 0 `win` | the target was touched and the stop was not. Long: `hi >= target && lo > stop`; short: `lo <= target && hi < stop` |
| bit 1 `notLoss` | the stop was not touched. Long: `lo > stop`; short: `hi < stop` |

**Rule for ties.** If one check window touched both the target and the stop, the call is a loss: `win = 0`, `notLoss = 0`. Callers can't benefit from coarse price checks.

### Score circuit: 97 inputs, 10 outputs

| Bits | Name |
|---|---|
| 0 | `long` |
| 1–32 | `entry` |
| 33–64 | `target` |
| 65–96 | `stop` |

The output is `points`, 10 bits: `min(640, floor(reward * 64 / risk))`, where `reward = |target - entry|` and `risk = |entry - stop|`. The unit is 1/64 R, and the cap is 10R. An app scores a loss as −64 (−1R). The circuit is only defined for calls whose target and stop sit on opposite sides of the entry; apps must reject other calls before they reach it.

## Contract interface

```solidity
interface IVerifiableRulings {
    /// TapeOut processor and circuit IDs this app rules with. Must not change after deployment.
    function chip() external view returns (address);
    function chipId() external view returns (uint256);       // ruling circuit, 130 in / 2 out
    function scoreChipId() external view returns (uint256);  // score circuit, 97 in / 10 out
    /// The ruling and score exactly as the circuits give them. View functions, free to call.
    function rule(bool long, uint32 hi, uint32 lo, uint32 target, uint32 stop) external view returns (bool win, bool loss);
    function winPoints(bool long, uint32 entry, uint32 target, uint32 stop) external view returns (int32);
}
```

An adopting contract must check at construction that `circuitInfo(chipId)` reports 130 inputs and 2 outputs and `circuitInfo(scoreChipId)` reports 97 and 10, as `Receipts.sol` does.

## What the circuit does not decide

- **Where prices come from.** The app supplies `hi`, `lo` and `entry`. Receipts reads X Layer DEX pools as a 60-second TWAP and posts each snapshot with its source block, so the inputs can be re-read. Other apps may use another tape, but they should publish theirs the same way.
- **When a call starts.** Receipts takes the entry from the snapshot at the sealing block, so the caller never types a price.

## Reference

- Netlist builders and plain-code references: `app/src/core/scorer.ts` (`cellCall`, `cellScore`, `referenceOutcome`, `referencePoints`).
- Consumer: `contracts/src/Receipts.sol`.
- Conformance vectors: `contracts/test/fixtures/receipts.json`. These are 38 ruling cases and 12 score cases, checked in `Receipts.t.sol`.
