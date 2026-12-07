// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Minimal view of a TapeOut circuits (processor) contract on X Layer.
/// eval: inputs/outputs bit-packed LSB-first per byte (TAP-02).
interface ITapeCircuits {
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);
    function netlist(uint256 id) external view returns (bytes memory);
    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
}
