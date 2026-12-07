// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DrandQuicknetVerifier} from "../src/DrandQuicknetVerifier.sol";
import {IBeaconVerifier} from "../src/IBeaconVerifier.sol";

contract DrandQuicknetVerifierTest is Test {
    // real quicknet beacon, checked off chain with @noble/curves against the quicknet group key
    uint64 constant ROUND = 20791007;
    bytes constant SIG = hex"8d2c8bbc37170dbacc5e280a21d4e195cff5f32a19fd6a58633fa4e4670478b5fb39bc13dd8f8c4372c5a76191198ac5";
    DrandQuicknetVerifier v;

    function setUp() public { v = new DrandQuicknetVerifier(); }

    function test_realBeacon() public view { assertTrue(v.verify(ROUND, SIG)); }
    function test_wrongRound() public view { assertFalse(v.verify(ROUND + 1, SIG)); }
    function test_badLength() public view { assertFalse(v.verify(ROUND, hex"1234")); }
    function test_gas() public {
        uint256 g = gasleft();
        v.verify(ROUND, SIG);
        emit log_named_uint("verify gas", g - gasleft());
    }
}
