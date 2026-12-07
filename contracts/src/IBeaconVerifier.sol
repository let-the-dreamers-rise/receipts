// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IBeaconVerifier {
    function verify(uint64 round, bytes calldata signature) external view returns (bool);
}
