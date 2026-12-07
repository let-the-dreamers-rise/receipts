// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Receipts, IERC20} from "../src/Receipts.sol";
import {ITapeCircuits} from "../src/ITapeCircuits.sol";
import {MockProcessor} from "./mocks/MockProcessor.sol";
import {PoolTape, IUniV3Pool} from "../src/PoolTape.sol";
import {FakePool} from "./PoolTape.t.sol";

contract MockUSD {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        require(allowance[f][msg.sender] >= v && balanceOf[f] >= v, "funds");
        allowance[f][msg.sender] -= v; balanceOf[f] -= v; balanceOf[t] += v; return true;
    }
}

contract ReceiptsTest is Test {
    MockProcessor proc;
    MockUSD usd;
    Receipts rc;
    address treasury = makeAddr("treasury");
    address kol = makeAddr("kol");
    address fan = makeAddr("fan");
    string fx;
    uint64 constant T0 = 1_764_000_000;
    uint256 scoreId;

    function setUp() public {
        vm.warp(T0);
        fx = vm.readFile("test/fixtures/receipts.json");
        proc = new MockProcessor();
        uint256 ge = proc.tapeout(vm.parseJsonBytes(fx, ".ge.hex"), 64, 1);
        bytes memory nl = vm.parseJsonBytes(fx, ".call.hex");
        _patchRefs(nl, address(proc));
        uint256 callId = proc.tapeout(nl, 130, 2);
        assertEq(ge, 1);
        assertEq(proc.tapeout(vm.parseJsonBytes(fx, ".sub32.hex"), 64, 33), 3);
        assertEq(proc.tapeout(vm.parseJsonBytes(fx, ".sub33.hex"), 66, 34), 4);
        bytes memory sc = vm.parseJsonBytes(fx, ".score.hex");
        _patchRefs(sc, address(proc));
        scoreId = proc.tapeout(sc, 97, 10);
        usd = new MockUSD();
        rc = new Receipts(IERC20(address(usd)), ITapeCircuits(address(proc)), callId, scoreId, treasury);
        rc.listToken("OKB", 2); // price in cents
        rc.listToken("ETH", 0);
        _snap(5000, 3000);
        vm.prank(kol); rc.join("kol", 20e6);
    }

    // ---------- helpers ----------
    function _patchRefs(bytes memory nl, address cpu) internal pure {
        uint256 p;
        while (p < nl.length) {
            if (uint8(nl[p]) == 0) { p += 7; continue; }
            bytes20 a = bytes20(cpu);
            for (uint256 i; i < 20; i++) nl[p + 1 + i] = a[i];
            p += 31 + 3 * uint256(uint8(nl[p + 29]));
        }
    }
    function _snap(uint32 okb, uint32 eth) internal {
        uint32[] memory ps = new uint32[](2); ps[0] = okb; ps[1] = eth;
        rc.postSnapshot(uint64(block.number), ps);
    }
    function _round(uint64 t) internal pure returns (uint64) { return (t - 1692803367) / 3 + 2; }
    function _seal(bool long, uint32 target, uint32 stop, uint32 horizon) internal returns (uint256 id, bytes32 salt) {
        salt = keccak256(abi.encode(target, stop, horizon, long));
        bytes32 cm = rc.callCommitment(kol, 0, long, target, stop, horizon, salt);
        vm.prank(kol);
        id = rc.sealCall(cm, _round(uint64(block.timestamp) + 1800), hex"aa", hex"bb");
    }
    function _later(uint256 dt, uint32 okb) internal { vm.warp(block.timestamp + dt); _snap(okb, 3000); }

    // ---------- the chip ----------
    function test_chipMatchesReference() public view {
        for (uint256 i; i < 40; i++) {
            string memory k = string.concat(".vectors[", vm.toString(i), "]");
            (bool win, bool loss) = rc.rule(
                vm.parseJsonBool(fx, string.concat(k, ".long")),
                uint32(vm.parseJsonUint(fx, string.concat(k, ".hi"))),
                uint32(vm.parseJsonUint(fx, string.concat(k, ".lo"))),
                uint32(vm.parseJsonUint(fx, string.concat(k, ".target"))),
                uint32(vm.parseJsonUint(fx, string.concat(k, ".stop"))));
            assertEq(win, vm.parseJsonBool(fx, string.concat(k, ".win")), k);
            assertEq(loss, vm.parseJsonBool(fx, string.concat(k, ".loss")), k);
        }
    }
    function test_rejectsWrongChip() public {
        uint256 ge = 1; // 64 in, 1 out
        vm.expectRevert(Receipts.BadInput.selector);
        new Receipts(IERC20(address(usd)), ITapeCircuits(address(proc)), ge, 5, treasury);
    }

    // ---------- money ----------
    function test_subscribeSplitsFee() public {
        usd.mint(fan, 100e6);
        vm.startPrank(fan);
        usd.approve(address(rc), type(uint256).max);
        rc.subscribe(kol, 2);
        vm.stopPrank();
        assertEq(usd.balanceOf(kol), 36e6);
        assertEq(usd.balanceOf(treasury), 4e6);
        assertEq(rc.subscribedUntil(kol, fan), T0 + 60 days);
        vm.prank(fan); rc.subscribe(kol, 1); // extends from the current end
        assertEq(rc.subscribedUntil(kol, fan), T0 + 90 days);
    }
    function test_subscribeUnknownCaller() public {
        vm.expectRevert(Receipts.BadInput.selector);
        vm.prank(fan); rc.subscribe(fan, 1);
    }
    function test_onlyKeeperPostsPrices() public {
        uint32[] memory ps = new uint32[](2);
        vm.expectRevert(Receipts.NotKeeper.selector);
        vm.prank(fan); rc.postSnapshot(1, ps);
    }

    // ---------- calls ----------
    function test_longWins() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 days);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, salt);
        assertEq(rc.getCall(id).entry, 5000);
        _later(600, 5200);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Revealed)); // still open
        _later(600, 5510);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Won));
        (,, uint32 n, uint32 w, uint32 l, int64 score,) = rc.callers(kol);
        assertEq(n, 1); assertEq(w, 1); assertEq(l, 0); assertEq(score, 160); // 500 up for 200 risked = 2.5R (in 1/64 R)
        assertEq(rc.getCall(id).points, 160);
    }
    function test_winScoredLaterWhenScoreChipDoesNotFit() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 days);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, salt);
        _later(600, 5510);
        rc.resolve{gas: 8_000_000}(id); // enough for the ruling chip, not for the score chip
        assertEq(uint8(rc.getCall(id).state), uint8(Receipts.State.Won));
        assertEq(rc.getCall(id).points, rc.UNSCORED());
        (,,, uint32 w,, int64 score,) = rc.callers(kol);
        assertEq(w, 1); assertEq(score, 0);
        rc.score(id);
        assertEq(rc.getCall(id).points, 160);
        (,,,,, score,) = rc.callers(kol);
        assertEq(score, 160);
        vm.expectRevert(Receipts.NotReady.selector);
        rc.score(id);
    }
    function _poolTape() internal returns (FakePool okb, FakePool eth, PoolTape t) {
        okb = new FakePool(); eth = new FakePool();
        PoolTape.Feed[] memory f = new PoolTape.Feed[](2);
        f[0] = PoolTape.Feed(IUniV3Pool(address(okb)), false, 6, 18, 2, 60); // OKB in cents, like the listing
        f[1] = PoolTape.Feed(IUniV3Pool(address(eth)), false, 6, 18, 0, 60);
        t = new PoolTape(f);
    }
    /// Trustless mode: once the pool tape is set, prices come only from the pools, and nobody can post one.
    function test_trustlessTape() public {
        (FakePool okb, FakePool eth, PoolTape t) = _poolTape();
        okb.set(229452 * 60); eth.set(196296 * 60);
        vm.expectRevert(Receipts.NotAdmin.selector);
        vm.prank(kol); rc.setPoolTape(t);
        PoolTape.Feed[] memory wrong = new PoolTape.Feed[](2);
        wrong[0] = PoolTape.Feed(IUniV3Pool(address(okb)), false, 6, 18, 3, 60); // OKB in tenths of a cent: wrong units
        wrong[1] = PoolTape.Feed(IUniV3Pool(address(eth)), false, 6, 18, 0, 60);
        PoolTape bad = new PoolTape(wrong);
        vm.expectRevert(Receipts.BadInput.selector);
        rc.setPoolTape(bad);
        rc.setPoolTape(t);
        vm.expectRevert(Receipts.BadInput.selector);
        rc.setPoolTape(t);                                   // one-way
        vm.expectRevert(Receipts.TapeIsTrustless.selector);
        rc.listToken("SOL", 3);
        vm.expectRevert(Receipts.TapeIsTrustless.selector);
        rc.postSnapshot(0, new uint32[](2));                 // the keeper can no longer post prices
        vm.warp(block.timestamp + 30);
        vm.prank(kol); rc.pullSnapshot();                    // anyone can pull
        uint256 s = rc.snapCount();
        assertEq(rc.priceAt(s, 0), 10852);                   // OKB 108.52
        assertEq(rc.priceAt(s, 1), 2988);                    // ETH 2,988
        assertEq(rc.snapSource(s), block.number);
        vm.expectRevert(Receipts.TooSoon.selector);
        rc.pullSnapshot();
    }
    function test_shortStoppedOut() public {
        (uint256 id, bytes32 salt) = _seal(false, 4500, 5300, 1 days);
        rc.reveal(id, 0, false, 4500, 5300, 1 days, salt);
        _later(600, 5350);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Lost));
        (,,,,, int64 score,) = rc.callers(kol);
        assertEq(score, -64);
    }
    function test_bothTouchedInOneCheckCountsAsLoss() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 days);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, salt);
        _later(60, 5600);
        _later(60, 4700);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Lost));
    }
    function test_firstTouchCountsWhenCheckedEachSnapshot() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 days);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, salt);
        _later(60, 5600);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Won));
        _later(60, 4700); // the later crash does not undo a win already ruled
        assertEq(uint8(rc.getCall(id).state), uint8(Receipts.State.Won));
    }
    function test_expires() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 hours);
        rc.reveal(id, 0, true, 5500, 4800, 1 hours, salt);
        _later(1800, 5100);
        _later(1800, 5100);
        _later(1800, 9999); // after the horizon: ignored
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Expired));
        assertEq(rc.getCall(id).hi, 5100);
    }
    function test_priceAfterSealNotBefore() public {
        (uint256 id, bytes32 salt) = _seal(true, 5500, 4800, 1 days);
        // the caller can't pick a better entry: it is the tape price when sealed
        _snap(4000, 3000);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, salt);
        assertEq(rc.getCall(id).entry, 5000);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Lost));
    }
    function test_revealWrongSaltFails() public {
        (uint256 id,) = _seal(true, 5500, 4800, 1 days);
        vm.expectRevert(Receipts.BadReveal.selector);
        rc.reveal(id, 0, true, 5500, 4800, 1 days, bytes32(0));
    }
    function test_revealNonsenseCallFails() public {
        // "long" with the target below the entry: the call didn't make sense when it was sealed
        (uint256 id, bytes32 salt) = _seal(true, 4900, 4800, 1 days);
        vm.expectRevert(Receipts.BadReveal.selector);
        rc.reveal(id, 0, true, 4900, 4800, 1 days, salt);
    }
    function test_unopenedCallIsForfeited() public {
        (uint256 id,) = _seal(true, 5500, 4800, 1 days);
        vm.expectRevert(Receipts.NotReady.selector);
        rc.forfeit(id);
        vm.warp(block.timestamp + 1800 + 1 hours + 10);
        rc.forfeit(id);
        assertEq(uint8(rc.getCall(id).state), uint8(Receipts.State.Forfeited));
        (,,,, uint32 l, int64 score,) = rc.callers(kol);
        assertEq(l, 1); assertEq(score, -64);
    }
    function test_revealRoundMustBeSoon() public {
        bytes32 cm = rc.callCommitment(kol, 0, true, 5500, 4800, 1 days, 0);
        vm.startPrank(kol);
        vm.expectRevert(Receipts.BadInput.selector);
        rc.sealCall(cm, _round(T0 - 60), "", ""); // in the past
        vm.expectRevert(Receipts.BadInput.selector);
        rc.sealCall(cm, _round(T0 + 8 days), "", ""); // too far out
        vm.stopPrank();
    }
    function test_onlyCallersSeal() public {
        vm.expectRevert(Receipts.NotCaller.selector);
        vm.prank(fan); rc.sealCall(0, _round(T0 + 60), "", "");
    }
    function test_scanInChunks() public {
        (uint256 id, bytes32 salt) = _seal(true, 9000, 1000, 30 days);
        rc.reveal(id, 0, true, 9000, 1000, 30 days, salt);
        for (uint256 i; i < 900; i++) _later(60, i == 850 ? 9100 : 5000);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Revealed));
        assertEq(rc.getCall(id).scanned, 1 + 400);
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Revealed));
        assertEq(uint8(rc.resolve(id)), uint8(Receipts.State.Won));
    }
    function test_winPoints() public view {
        assertEq(rc.winPoints(true, 5000, 5050, 4500), 6);       // risk 10% to make 1%: 0.1R
        assertEq(rc.winPoints(false, 5000, 4000, 5100), 640); // short, 10R
        assertEq(rc.winPoints(true, 5000, 9999, 4999), 640);  // capped (>= 16R path)
        assertEq(rc.winPoints(true, 5000, 6200, 4900), 640);  // capped (12R path)
        for (uint256 i; i < 12; i++) {
            string memory k = string.concat(".points[", vm.toString(i), "]");
            assertEq(uint256(int256(rc.winPoints(vm.parseJsonBool(fx, string.concat(k, ".long")), uint32(vm.parseJsonUint(fx, string.concat(k, ".entry"))),
                uint32(vm.parseJsonUint(fx, string.concat(k, ".target"))), uint32(vm.parseJsonUint(fx, string.concat(k, ".stop")))))),
                vm.parseJsonUint(fx, string.concat(k, ".points")), k);
        }
    }
    function test_sealBlockRecorded() public {
        vm.roll(777);
        (uint256 id,) = _seal(true, 5500, 4800, 1 days);
        assertEq(rc.getCall(id).sealBlock, 777);
    }
    function test_scoreGas() public {
        uint256 g = gasleft();
        rc.winPoints(true, 5000, 5500, 4800);
        emit log_named_uint("winPoints() gas via mock processor", g - gasleft());
    }
    function test_ruleGas() public {
        uint256 g = gasleft();
        rc.rule(true, 5600, 4900, 5500, 4800);
        emit log_named_uint("rule() gas via mock processor", g - gasleft());
    }
}
