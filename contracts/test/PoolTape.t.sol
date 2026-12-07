// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PoolTape, IUniV3Pool} from "../src/PoolTape.sol";

/// A pool whose TWAP tick is set by the test: tickCumulatives = [0, tick * window].
contract FakePool {
    int56 public tickTimesWindow;
    function set(int56 v) external { tickTimesWindow = v; }
    function observe(uint32[] calldata) external view returns (int56[] memory c, uint160[] memory s) {
        c = new int56[](2); c[1] = tickTimesWindow; s = new uint160[](2);
    }
}

contract PoolTapeTest is Test {
    FakePool btc; FakePool eth; FakePool okb; PoolTape tape;

    function setUp() public {
        btc = new FakePool(); eth = new FakePool(); okb = new FakePool();
        PoolTape.Feed[] memory f = new PoolTape.Feed[](3);
        // same layout as the X Layer pools: token0 = USDT (6), token1 = asset
        f[0] = PoolTape.Feed(IUniV3Pool(address(btc)), false, 6, 8, 3, 60);
        f[1] = PoolTape.Feed(IUniV3Pool(address(eth)), false, 6, 18, 5, 60);
        f[2] = PoolTape.Feed(IUniV3Pool(address(okb)), false, 6, 18, 6, 60);
        tape = new PoolTape(f);
    }

    function test_pow() public view {
        assertEq(tape.pow(0), 1 << 128);
        // 1.0001^10000 = 2.71814592682...
        assertApproxEqRel(tape.pow(10000), 2718145926825225 * (uint256(1) << 128) / 1e15, 1e9);
        assertApproxEqRel(tape.pow(-10000), (uint256(1) << 128) * 1e15 / 2718145926825225, 1e9);
    }
    /// Expected values from Python's Decimal at 80 digits: floor(1.0001^(-tick) * 10^(dec1 - dec0 + decimals)).
    function test_pricesMatchOffChainMath() public {
        btc.set(-68752 * 60);
        eth.set(196296 * 60);
        okb.set(229452 * 60);
        uint32[] memory p = tape.read();
        assertApproxEqAbs(p[0], 96763627, 1);  // BTC 96,763.627
        assertApproxEqAbs(p[1], 298812843, 1); // ETH 2,988.12843
        assertApproxEqAbs(p[2], 108523669, 1); // OKB 108.523669
    }
    function test_negativeTickRoundsDown() public {
        btc.set(-68752 * 60 - 1); // average -68752.0167: Uniswap floors to -68753
        assertApproxEqAbs(tape.price(0), 96773303, 1);
    }
    function test_outOfRange() public {
        okb.set(int56(300000) * 60);
        vm.expectRevert(PoolTape.TickOutOfRange.selector);
        tape.price(2);
    }
}
