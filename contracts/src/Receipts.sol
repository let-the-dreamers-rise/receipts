// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ITapeCircuits} from "./ITapeCircuits.sol";
import {PoolTape} from "./PoolTape.sol";

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title Receipts: crypto calls that can't be deleted, faked or cherry-picked.
/// @notice A caller seals a call (token, long/short, target, stop, horizon). Only its fingerprint is public at
/// first, so the call is timestamped before the market moves. Subscribers get the call at once (the key is
/// wrapped to them off chain and posted in the event). Everyone else gets it at a drand round chosen up front:
/// the call is time-locked to that round, so it opens whether or not the caller wants it to. The entry price
/// is the price on the tape when the call was sealed, not one the caller types. A TapeOut chip rules each call
/// (win, loss or open) from the highest and lowest price on the tape over the call's horizon.
contract Receipts {
    // ---------- price tape ----------
    struct Token { string symbol; uint8 decimals; bool live; } // price units: price * 10^decimals fits in uint32
    Token[] public tokens;
    uint256 public snapCount;
    mapping(uint256 => uint64) public snapTime;      // snapshot -> unix time
    mapping(uint256 => uint64) public snapSource;    // snapshot -> X Layer mainnet block the prices were read at
    mapping(uint256 => mapping(uint256 => uint32)) public priceAt; // snapshot -> token -> price units
    mapping(address => bool) public isKeeper;
    PoolTape public tape;                            // set: prices come only from the pools (trustless mode)
    uint64 public constant MIN_GAP = 30;             // seconds between pulled snapshots
    address public admin;

    // ---------- callers and subscriptions ----------
    struct Caller { string handle; uint256 price30d; uint32 calls; uint32 wins; uint32 losses; int64 score; bool live; } // score: sum of points, in 1/64 R
    mapping(address => Caller) public callers;
    address[] public callerList;
    mapping(address => mapping(address => uint64)) public subscribedUntil; // caller -> follower -> unix time
    mapping(address => bytes) public followerKey;   // X25519 public key a follower publishes to receive call keys
    IERC20 public immutable usd;
    address public treasury;
    uint16 public constant FEE_BPS = 1000;          // 10% to Receipts, 90% to the caller

    // ---------- calls ----------
    enum State { Sealed, Revealed, Won, Lost, Expired, Forfeited }
    struct Call {
        address caller; uint64 sealedAt; uint64 snapAtSeal; uint64 revealRound; bytes32 commitment;
        State state; uint8 token; bool long; uint32 target; uint32 stop; uint32 entry; uint32 horizon; // seconds
        uint32 hi; uint32 lo; uint64 scanned; uint64 resolvedAt; uint64 sealBlock; int32 points; // points: 1/64 R
    }
    Call[] internal calls;
    ITapeCircuits public immutable chip;           // TapeOut processor holding the ruling circuit
    uint256 public immutable chipId;
    uint256 public immutable scoreChipId;          // the score chip: reward / risk in R, by a NAND divider
    uint32 public constant MAX_HORIZON = 30 days;
    uint64 public constant MAX_DELAY = 7 days;      // longest public delay a caller may choose
    uint64 public constant REVEAL_GRACE = 1 hours;  // after the reveal round, an unopened call counts as a loss
    uint256 public constant SCAN_STEP = 400;
    int32 public constant ONE_R = 64;               // points are in 1/64 R: a win scores its reward:risk (cap 10R), a loss -1R
    int32 public constant UNSCORED = type(int32).min; // a win whose score chip run is still owed (see score())
    // drand quicknet: round r is signed at GENESIS + (r - 1) * PERIOD
    uint64 public constant DRAND_GENESIS = 1692803367;
    uint64 public constant DRAND_PERIOD = 3;

    event TokenListed(uint256 indexed token, string symbol, uint8 decimals);
    event Snapshot(uint256 indexed snap, uint64 at, uint64 sourceBlock, uint32[] prices);
    event CallScored(uint256 indexed id, address indexed caller, int32 points, int64 callerScore);
    event PoolTapeSet(address tape);
    event CallerJoined(address indexed caller, string handle, uint256 price30d);
    event Subscribed(address indexed caller, address indexed follower, uint64 until, uint256 paid);
    event FollowerKey(address indexed follower, bytes key);
    /// sealedCall: the call time-locked (tlock) to revealRound; keyWraps: the call key wrapped to each subscriber
    event CallSealed(uint256 indexed id, address indexed caller, bytes32 commitment, uint64 revealRound, uint64 snap, bytes sealedCall, bytes keyWraps);
    event CallRevealed(uint256 indexed id, uint8 token, bool long, uint32 entry, uint32 target, uint32 stop, uint32 horizon);
    event CallResolved(uint256 indexed id, address indexed caller, State outcome, uint32 hi, uint32 lo, int64 callerScore);
    event CallScanned(uint256 indexed id, uint64 upToSnap, uint32 hi, uint32 lo);

    error NotAdmin(); error NotKeeper(); error NotCaller(); error BadInput(); error BadReveal(); error NotReady(); error PayFailed(); error TapeIsTrustless(); error TooSoon();

    constructor(IERC20 usd_, ITapeCircuits chip_, uint256 chipId_, uint256 scoreChipId_, address treasury_) {
        usd = usd_; chip = chip_; chipId = chipId_; scoreChipId = scoreChipId_; treasury = treasury_; admin = msg.sender; isKeeper[msg.sender] = true;
        (uint32 nIn, uint32 nOut,,) = chip_.circuitInfo(chipId_);
        if (nIn != 130 || nOut != 2) revert BadInput();
        (nIn, nOut,,) = chip_.circuitInfo(scoreChipId_);
        if (nIn != 97 || nOut != 10) revert BadInput();
    }

    // ---------- admin and keeper ----------
    function setKeeper(address k, bool on) external { if (msg.sender != admin) revert NotAdmin(); isKeeper[k] = on; }
    function listToken(string calldata symbol, uint8 decimals) external {
        if (msg.sender != admin) revert NotAdmin();
        if (address(tape) != address(0)) revert TapeIsTrustless(); // the tape's token list is fixed
        tokens.push(Token(symbol, decimals, true));
        emit TokenListed(tokens.length - 1, symbol, decimals);
    }
    /// Keeper mode (testnets, where X Layer's pools don't exist): prices are read from X Layer mainnet pools at
    /// sourceBlock; anyone can re-read that block and check them. Turned off for good once a pool tape is set.
    function postSnapshot(uint64 sourceBlock, uint32[] calldata prices) external {
        if (!isKeeper[msg.sender]) revert NotKeeper();
        if (address(tape) != address(0)) revert TapeIsTrustless();
        if (prices.length != tokens.length) revert BadInput();
        _snap(sourceBlock, prices);
    }
    /// Trustless mode (X Layer mainnet): the contract reads the pools itself. One-way: once set, no keeper or
    /// admin can post a price again.
    function setPoolTape(PoolTape t) external {
        if (msg.sender != admin) revert NotAdmin();
        if (address(tape) != address(0) || t.count() != tokens.length) revert BadInput();
        for (uint256 i; i < tokens.length; i++) if (uint8(t.feed(i).decimals) != tokens[i].decimals) revert BadInput(); // same price units
        tape = t;
        emit PoolTapeSet(address(t));
    }
    /// Anyone can take a snapshot from the pools, at most once per MIN_GAP.
    function pullSnapshot() external {
        if (address(tape) == address(0)) revert NotReady();
        if (snapCount > 0 && block.timestamp < snapTime[snapCount] + MIN_GAP) revert TooSoon();
        _snap(uint64(block.number), tape.read());
    }
    function _snap(uint64 sourceBlock, uint32[] memory prices) internal {
        uint256 s = ++snapCount;
        snapTime[s] = uint64(block.timestamp); snapSource[s] = sourceBlock;
        for (uint256 i; i < prices.length; i++) priceAt[s][i] = prices[i];
        emit Snapshot(s, uint64(block.timestamp), sourceBlock, prices);
    }

    // ---------- callers and followers ----------
    function join(string calldata handle, uint256 price30d) external {
        if (bytes(handle).length == 0 || bytes(handle).length > 32) revert BadInput();
        Caller storage c = callers[msg.sender];
        if (!c.live) { c.live = true; callerList.push(msg.sender); }
        c.handle = handle; c.price30d = price30d;
        emit CallerJoined(msg.sender, handle, price30d);
    }
    function setFollowerKey(bytes calldata key) external { if (key.length != 32) revert BadInput(); followerKey[msg.sender] = key; emit FollowerKey(msg.sender, key); }
    function subscribe(address caller, uint256 months) external {
        Caller storage c = callers[caller];
        if (!c.live || months == 0 || months > 12) revert BadInput();
        uint256 total = c.price30d * months;
        uint256 fee = total * FEE_BPS / 10_000;
        if (total > 0) {
            if (!usd.transferFrom(msg.sender, caller, total - fee)) revert PayFailed();
            if (fee > 0 && !usd.transferFrom(msg.sender, treasury, fee)) revert PayFailed();
        }
        uint64 from = subscribedUntil[caller][msg.sender] > block.timestamp ? subscribedUntil[caller][msg.sender] : uint64(block.timestamp);
        uint64 until = from + uint64(30 days * months);
        subscribedUntil[caller][msg.sender] = until;
        emit Subscribed(caller, msg.sender, until, total);
    }

    // ---------- calls ----------
    function callCommitment(address caller, uint8 token, bool long, uint32 target, uint32 stop, uint32 horizon, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encodePacked("RECEIPTS/v1", caller, token, long, target, stop, horizon, salt));
    }
    function roundTime(uint64 round) public pure returns (uint64) { return DRAND_GENESIS + (round - 1) * DRAND_PERIOD; }

    function sealCall(bytes32 commitment, uint64 revealRound, bytes calldata sealedCall, bytes calldata keyWraps) external returns (uint256 id) {
        if (!callers[msg.sender].live) revert NotCaller();
        if (snapCount == 0) revert NotReady();
        if (revealRound == 0) revert BadInput();
        uint64 rt = roundTime(revealRound);
        if (rt < block.timestamp || rt > block.timestamp + MAX_DELAY) revert BadInput();
        id = calls.length;
        Call storage c = calls.push();
        c.caller = msg.sender; c.sealedAt = uint64(block.timestamp); c.snapAtSeal = uint64(snapCount);
        c.revealRound = revealRound; c.commitment = commitment; c.scanned = uint64(snapCount); c.sealBlock = uint64(block.number);
        callers[msg.sender].calls++;
        emit CallSealed(id, msg.sender, commitment, revealRound, uint64(snapCount), sealedCall, keyWraps);
    }
    /// Anyone can reveal: usually the keeper, which opens the time-lock at revealRound. The caller may also
    /// reveal early. Outcomes are judged on prices from the seal onward, so revealing late changes nothing.
    function reveal(uint256 id, uint8 token, bool long, uint32 target, uint32 stop, uint32 horizon, bytes32 salt) external {
        Call storage c = calls[id];
        if (c.state != State.Sealed) revert BadReveal();
        if (callCommitment(c.caller, token, long, target, stop, horizon, salt) != c.commitment) revert BadReveal();
        if (token >= tokens.length || horizon == 0 || horizon > MAX_HORIZON) revert BadReveal();
        uint32 entry = priceAt[c.snapAtSeal][token];
        // a call must make sense at the moment it was sealed: target and stop on opposite sides of the entry
        if (long ? !(target > entry && stop < entry) : !(target < entry && stop > entry)) revert BadReveal();
        c.state = State.Revealed; c.token = token; c.long = long; c.target = target; c.stop = stop; c.entry = entry; c.horizon = horizon;
        c.hi = entry; c.lo = entry;
        emit CallRevealed(id, token, long, entry, target, stop, horizon);
    }
    /// A sealed call nobody could open (bad ciphertext, lost salt) counts as a loss once its round is long past.
    /// So a caller can't seal a call, watch the market, and quietly let the losers vanish.
    function forfeit(uint256 id) external {
        Call storage c = calls[id];
        if (c.state != State.Sealed || block.timestamp <= roundTime(c.revealRound) + REVEAL_GRACE) revert NotReady();
        c.state = State.Forfeited; c.resolvedAt = uint64(block.timestamp);
        c.points = -ONE_R;
        Caller storage k = callers[c.caller];
        k.losses++; k.score -= ONE_R;
        emit CallResolved(id, c.caller, State.Forfeited, 0, 0, k.score);
    }
    /// Reads the tape since the last check (up to SCAN_STEP snapshots), then asks the chip for a ruling on the
    /// high and low so far. Anyone can call it at any time; the keeper calls it after every snapshot, so a
    /// target or stop is caught at the snapshot that touched it. If one check window touches both, the stop wins.
    function resolve(uint256 id) external returns (State) {
        Call storage c = calls[id];
        if (c.state != State.Revealed) revert NotReady();
        uint64 end = c.sealedAt + c.horizon;
        uint32 hi = c.hi; uint32 lo = c.lo; bool past = block.timestamp > end;
        uint256 s = c.scanned + 1; uint256 last = snapCount;
        if (last > c.scanned + SCAN_STEP) last = c.scanned + SCAN_STEP;
        for (; s <= last; s++) {
            if (snapTime[s] > end) { past = true; break; }
            uint32 p = priceAt[s][c.token];
            if (p > hi) hi = p;
            if (p < lo) lo = p;
        }
        bool done = s > snapCount || (s <= snapCount && snapTime[s] > end); // nothing left to read in the window
        c.scanned = uint64(s - 1); c.hi = hi; c.lo = lo;
        (bool win, bool loss) = rule(c.long, hi, lo, c.target, c.stop);
        State out;
        if (loss) out = State.Lost;
        else if (win) out = State.Won;
        else if (past && done) out = State.Expired;
        else { emit CallScanned(id, c.scanned, hi, lo); return State.Revealed; }
        c.state = out; c.resolvedAt = uint64(block.timestamp);
        Caller storage k = callers[c.caller];
        if (out == State.Won) {
            k.wins++;
            // The score chip is the heaviest eval. If it can't fit in this transaction, the win stands and the
            // points wait for score(id), which anyone can send with more gas.
            try this.winPoints(c.long, c.entry, c.target, c.stop) returns (int32 p) { c.points = p; }
            catch { c.points = UNSCORED; }
        }
        else if (out == State.Lost) { c.points = -ONE_R; k.losses++; }
        if (c.points != UNSCORED) k.score += c.points;
        emit CallResolved(id, c.caller, out, hi, lo, k.score);
        return out;
    }
    /// Scores a win whose points did not fit in its resolve() transaction.
    function score(uint256 id) external {
        Call storage c = calls[id];
        if (c.state != State.Won || c.points != UNSCORED) revert NotReady();
        c.points = winPoints(c.long, c.entry, c.target, c.stop);
        Caller storage k = callers[c.caller];
        k.score += c.points;
        emit CallScored(id, c.caller, c.points, k.score);
    }
    /// R-multiple of a win, computed by the score chip (a NAND restoring divider anyone can re-run):
    /// floor(reward * 64 / risk), capped at 10R. A call that risks 10% to make 1% scores 0.1R when it wins.
    function winPoints(bool long, uint32 entry, uint32 target, uint32 stop) public view returns (int32) {
        bytes memory input = new bytes(13); // 97 bits
        _set(input, 0, long); _bus(input, 1, entry); _bus(input, 33, target); _bus(input, 65, stop);
        bytes memory out = chip.eval(scoreChipId, input);
        return int32(uint32(uint8(out[0])) | (uint32(uint8(out[1])) & 0x03) << 8);
    }
    /// The ruling, by the TapeOut chip: anyone can run the same eval for free.
    function rule(bool long, uint32 hi, uint32 lo, uint32 target, uint32 stop) public view returns (bool win, bool loss) {
        bytes memory input = new bytes(17); // 130 bits
        _set(input, 0, true); _set(input, 1, long);
        _bus(input, 2, hi); _bus(input, 34, lo); _bus(input, 66, target); _bus(input, 98, stop);
        bytes memory out = chip.eval(chipId, input);
        win = uint8(out[0]) & 1 == 1;
        loss = uint8(out[0]) & 2 == 0;
    }

    // ---------- views ----------
    function callCount() external view returns (uint256) { return calls.length; }
    function getCall(uint256 id) external view returns (Call memory) { return calls[id]; }
    function tokenCount() external view returns (uint256) { return tokens.length; }
    function callerCount() external view returns (uint256) { return callerList.length; }

    function _bus(bytes memory b, uint256 at, uint32 v) private pure { for (uint256 i; i < 32; i++) _set(b, at + i, (v >> i) & 1 == 1); }
    function _set(bytes memory b, uint256 i, bool bit) private pure { if (bit) b[i >> 3] = bytes1(uint8(b[i >> 3]) | uint8(1 << (i & 7))); }
}
