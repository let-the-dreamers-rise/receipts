// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TapeOut stand-in for X Layer testnet (chain 1952), where the TapeOut factory has no code.
/// @notice Same TAP-02 netlist format and eval semantics as the mainnet processors for combinational
/// circuits: NAND and REF (to circuits on this processor), signal 0 = 0, 1 = 1, inputs from 2, outputs are
/// the last nOut signals, bits LSB first. No transistors and no fees. NOT a TapeOut deployment: the same
/// netlists are taped out on the real TapeOut contracts in the mainnet-fork proof.
contract TapeOutStandIn {
    string public constant name = "Sealed testnet processor (TapeOut stand-in)";
    uint256 public constant TAPEOUT_FEE = 0;
    mapping(uint256 => address) public ownerOf;
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    struct C { bytes nl; uint32 nIn; uint32 nOut; uint32 gates; }
    mapping(uint256 => C) public cs;
    uint256 public nextId;

    function tapeout(bytes calldata nl, uint32 nIn, uint32 nOut) external payable returns (uint256 id) {
        require(msg.value == 0, "no fee on the stand-in");
        require(nIn != 0 && nOut != 0, "bad shape");
        id = ++nextId;
        cs[id] = C(nl, nIn, nOut, 0);
        cs[id].gates = _gates(nl);
        ownerOf[id] = msg.sender;
        emit Transfer(address(0), msg.sender, id);
    }

    function circuitInfo(uint256 id) external view returns (uint32, uint32, uint32, uint32) {
        C storage c = cs[id];
        require(c.nOut > 0, "no circuit");
        return (c.nIn, c.nOut, 0, c.gates);
    }

    function netlist(uint256 id) external view returns (bytes memory) { return cs[id].nl; }

    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory out) {
        C storage c = cs[id];
        bool[] memory o = _run(id, _unpack(inputs, c.nIn));
        out = new bytes((c.nOut + 7) / 8);
        for (uint256 i; i < o.length; i++) if (o[i]) out[i >> 3] = bytes1(uint8(out[i >> 3]) | uint8(1 << (i & 7)));
    }

    function _unpack(bytes calldata b, uint32 n) internal pure returns (bool[] memory v) {
        v = new bool[](n);
        for (uint256 i; i < n; i++) v[i] = (i >> 3) < b.length && (uint8(b[i >> 3]) >> (i & 7)) & 1 == 1;
    }

    function _gates(bytes memory nl) internal view returns (uint32 g) {
        uint256 p;
        while (p < nl.length) {
            uint8 t = uint8(nl[p]);
            if (t == 0) { g++; p += 7; }
            else if (t == 2) {
                uint64 sid = uint64(bytes8(_slice(nl, p + 21, 8)));
                g += cs[sid].gates;
                p += 31 + 3 * uint256(uint8(nl[p + 29]));
            } else revert("unsupported");
        }
    }

    function _run(uint256 id, bool[] memory ins) internal view returns (bool[] memory outs) {
        C storage c = cs[id];
        bytes memory nl = c.nl;
        // upper bound on signals
        bool[] memory s = new bool[](2 + ins.length + nl.length);
        s[1] = true;
        for (uint256 i; i < ins.length; i++) s[2 + i] = ins[i];
        uint256 n = 2 + ins.length;
        uint256 p;
        while (p < nl.length) {
            uint8 t = uint8(nl[p]);
            if (t == 0) {
                uint256 a = _u24(nl, p + 1); uint256 b = _u24(nl, p + 4);
                require(a < n && b < n, "NAND: future signal");
                s[n++] = !(s[a] && s[b]);
                p += 7;
            } else {
                address cpu = address(bytes20(_slice(nl, p + 1, 20)));
                require(cpu == address(this), "REF: target not a registered CPU");
                uint64 sid = uint64(bytes8(_slice(nl, p + 21, 8)));
                uint8 ni = uint8(nl[p + 29]); uint8 no = uint8(nl[p + 30]);
                require(cs[sid].nIn == ni && cs[sid].nOut == no, "REF: pin mismatch");
                bool[] memory sub = new bool[](ni);
                for (uint256 k; k < ni; k++) { uint256 x = _u24(nl, p + 31 + 3 * k); require(x < n, "REF: future signal"); sub[k] = s[x]; }
                bool[] memory r = _run(sid, sub);
                for (uint256 k; k < no; k++) s[n++] = r[k];
                p += 31 + 3 * uint256(ni);
            }
        }
        outs = new bool[](c.nOut);
        for (uint256 i; i < c.nOut; i++) outs[i] = s[n - c.nOut + i];
    }

    function _u24(bytes memory b, uint256 p) internal pure returns (uint256) {
        return (uint256(uint8(b[p])) << 16) | (uint256(uint8(b[p + 1])) << 8) | uint256(uint8(b[p + 2]));
    }

    function _slice(bytes memory b, uint256 p, uint256 l) internal pure returns (bytes memory r) {
        r = new bytes(l);
        for (uint256 i; i < l; i++) r[i] = b[p + i];
    }
}
