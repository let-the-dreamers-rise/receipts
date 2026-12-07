// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IUniV3Pool {
    function observe(uint32[] calldata secondsAgos) external view returns (int56[] memory tickCumulatives, uint160[] memory);
}

/// @title PoolTape: prices read straight from X Layer DEX pools, with nobody in between.
/// @notice Each token is priced from a Uniswap v3 pool against a USD stablecoin, as a TWAP over `window` seconds
/// (a single trade or flash loan can't move a TWAP much). The result is in the tape's units: the USD price times
/// 10^decimals, as a uint32. The pools and windows are fixed at deployment, so nobody can swap in another source.
contract PoolTape {
    struct Feed { IUniV3Pool pool; bool assetIs0; int8 dec0; int8 dec1; int8 decimals; uint32 window; }
    Feed[] internal feeds;

    error BadFeed();
    error TickOutOfRange();
    error PriceOutOfRange(uint256 token);

    constructor(Feed[] memory f) {
        for (uint256 i; i < f.length; i++) {
            if (address(f[i].pool) == address(0) || f[i].window == 0) revert BadFeed();
            feeds.push(f[i]);
        }
    }
    function count() external view returns (uint256) { return feeds.length; }
    function feed(uint256 i) external view returns (Feed memory) { return feeds[i]; }

    /// Prices of every token now, in tape units.
    function read() external view returns (uint32[] memory prices) {
        prices = new uint32[](feeds.length);
        for (uint256 i; i < feeds.length; i++) prices[i] = price(i);
    }
    function price(uint256 i) public view returns (uint32) {
        Feed memory f = feeds[i];
        uint32[] memory ago = new uint32[](2);
        ago[0] = f.window;
        (int56[] memory cum,) = f.pool.observe(ago);
        int56 d = cum[1] - cum[0];
        int24 tick = int24(d / int56(uint56(f.window)));
        if (d < 0 && d % int56(uint56(f.window)) != 0) tick--; // round toward minus infinity, as Uniswap's OracleLibrary does
        // tick = log_1.0001(raw token1 per raw token0). USD per asset = 1.0001^e * 10^k:
        //   asset is token1: e = -tick, k = dec1 - dec0;  asset is token0: e = tick, k = dec0 - dec1
        int256 e = f.assetIs0 ? int256(tick) : -int256(tick);
        int256 k = (f.assetIs0 ? int256(f.dec0) - f.dec1 : int256(f.dec1) - f.dec0) + f.decimals;
        uint256 q = pow(e); // Q128
        uint256 u;
        if (k >= 0) u = (q * 10 ** uint256(k)) >> 128;
        else u = (q / 10 ** uint256(-k)) >> 128;
        if (u == 0 || u > type(uint32).max) revert PriceOutOfRange(i);
        return uint32(u);
    }

    /// 1.0001^e as a Q128 fixed-point number, for |e| < 2^18. Multiplies precomputed 2^128 / 1.0001^(2^i), then
    /// inverts for positive e (the same approach as Uniswap's TickMath, without the square root).
    function pow(int256 e) public pure returns (uint256 r) {
        uint256 a = e < 0 ? uint256(-e) : uint256(e);
        if (a >= 0x40000) revert TickOutOfRange();
        r = 1 << 128;
        if (a & 0x1 != 0) r = (r * 0xfff97272373d413259a46990580e2139) >> 128;
        if (a & 0x2 != 0) r = (r * 0xfff2e50f5f656932ef12357cf3c7fdcb) >> 128;
        if (a & 0x4 != 0) r = (r * 0xffe5caca7e10e4e61c3624eaa0941ccf) >> 128;
        if (a & 0x8 != 0) r = (r * 0xffcb9843d60f6159c9db58835c926643) >> 128;
        if (a & 0x10 != 0) r = (r * 0xff973b41fa98c081472e6896dfb254bf) >> 128;
        if (a & 0x20 != 0) r = (r * 0xff2ea16466c96a3843ec78b326b52860) >> 128;
        if (a & 0x40 != 0) r = (r * 0xfe5dee046a99a2a811c461f1969c3052) >> 128;
        if (a & 0x80 != 0) r = (r * 0xfcbe86c7900a88aedcffc83b479aa3a3) >> 128;
        if (a & 0x100 != 0) r = (r * 0xf987a7253ac413176f2b074cf7815e53) >> 128;
        if (a & 0x200 != 0) r = (r * 0xf3392b0822b70005940c7a398e4b70f2) >> 128;
        if (a & 0x400 != 0) r = (r * 0xe7159475a2c29b7443b29c7fa6e889d8) >> 128;
        if (a & 0x800 != 0) r = (r * 0xd097f3bdfd2022b8845ad8f792aa5825) >> 128;
        if (a & 0x1000 != 0) r = (r * 0xa9f746462d870fdf8a65dc1f90e061e4) >> 128;
        if (a & 0x2000 != 0) r = (r * 0x70d869a156d2a1b890bb3df62baf32f6) >> 128;
        if (a & 0x4000 != 0) r = (r * 0x31be135f97d08fd981231505542fcfa5) >> 128;
        if (a & 0x8000 != 0) r = (r * 0x9aa508b5b7a84e1c677de54f3e99bc8) >> 128;
        if (a & 0x10000 != 0) r = (r * 0x5d6af8dedb81196699c329225ee604) >> 128;
        if (a & 0x20000 != 0) r = (r * 0x2216e584f5fa1ea926041bedfe97) >> 128;
        if (e > 0) r = type(uint256).max / r;
    }
}
