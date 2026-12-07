// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BLS2} from "../lib/bls-solidity/BLS2.sol";
import {IBeaconVerifier} from "./IBeaconVerifier.sol";

/// @title Checks a drand quicknet beacon on chain (BLS12-381, EIP-2537 precompiles).
/// @notice quicknet signs sha256(uint64 round) on G1 with the RFC 9380 hash-to-curve; the group key is on G2.
/// With this verifier nobody, not even the caller, can post a fake beacon: the only signature
/// that passes is the one that also opens the time-locked call.
contract DrandQuicknetVerifier is IBeaconVerifier {
    bytes internal constant DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";

    function publicKey() internal pure returns (BLS2.PointG2 memory) {
        // drand quicknet group key 83cf0f28...ece45a (chain 52db9ba7...e971), uncompressed
        return BLS2.PointG2(
            0x03cf0f2896adee7eb8b5f01fcad39122,
            0x12c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d106451,
            0x0d1fec758c921cc22b0e17e63aaf4bcb,
            0x5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a,
            0x01a714f2edb74119a2f2b0d5a7c75ba9,
            0x02d163700a61bc224ededd8e63aef7be1aaf8e93d7a9718b047ccddb3eb5d68b,
            0x0e5db2b6bfbb01c867749cadffca88b3,
            0x6c24f3012ba09fc4d3022c5c37dce0f977d3adb5d183c7477c442b1f04515273
        );
    }

    function verify(uint64 round, bytes calldata signature) external view returns (bool) {
        if (signature.length != 48) return false;
        BLS2.PointG1 memory sig = BLS2.g1UnmarshalCompressed(signature);
        BLS2.PointG1 memory h = BLS2.hashToPoint(DST, abi.encodePacked(sha256(abi.encodePacked(round))));
        (bool ok, bool called) = BLS2.verifySingle(sig, publicKey(), h);
        return ok && called;
    }
}
