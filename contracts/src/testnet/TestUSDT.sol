// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Testnet stand-in for USDT on X Layer (6 decimals). Anyone can take 1,000 from the faucet once an hour.
contract TestUSDT {
    string public constant name = "Receipts test USDT";
    string public constant symbol = "tUSDT";
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public lastDrip;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    function faucet() external { faucetTo(msg.sender); }
    function faucetTo(address to) public {
        require(block.timestamp >= lastDrip[to] + 1 hours, "once an hour");
        lastDrip[to] = block.timestamp;
        _mint(to, 1000e6);
    }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; emit Approval(msg.sender, s, v); return true; }
    function transfer(address t, uint256 v) external returns (bool) { _move(msg.sender, t, v); return true; }
    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        uint256 a = allowance[f][msg.sender];
        if (a != type(uint256).max) { require(a >= v, "allowance"); allowance[f][msg.sender] = a - v; }
        _move(f, t, v); return true;
    }
    function _move(address f, address t, uint256 v) internal { require(balanceOf[f] >= v, "balance"); balanceOf[f] -= v; balanceOf[t] += v; emit Transfer(f, t, v); }
    function _mint(address t, uint256 v) internal { totalSupply += v; balanceOf[t] += v; emit Transfer(address(0), t, v); }
}
