// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Intent, Verdict, Reason, IntentLib, KIND_TRANSFER} from "../NaysayerTypes.sol";
import {IERC20Min} from "../interfaces/External.sol";

/// @title NaysayerGate (Tachi / SatVM, Bitcoin Signet)
/// @notice The lean sibling of NaysayerVault for a chain with a 1,000,000 gas cap per transaction and no native
/// value in contracts. It holds an ERC-20 and releases it only for a TRANSFER intent that (a) fits the owner's
/// mandate and (b) carries a fresh GRANTED verdict signed by Naysayer. The verdict is the SAME EIP-712 message
/// Naysayer anchors on Hedera HCS: `hcsSeq` in the Decision event points back to that ledger entry.
/// Like the vault, a refusal never reverts: it emits Decision(false, reason).
contract NaysayerGate {
    using IntentLib for Intent;
    using IntentLib for Verdict;

    event Decision(
        bytes32 indexed intentHash,
        bool allowed,
        uint8 reason,
        uint64 hcsSeq,
        uint256 amountIn,
        uint256 amountOut
    );

    address public immutable owner;
    address public immutable executor;
    address public immutable naysayerSigner;
    bytes32 public immutable DOMAIN_SEPARATOR;
    uint32 public immutable maxVerdictAge;

    uint256 public nonce;
    mapping(address => uint256) public maxTransfer; // token => cap per transfer (0 = token not allowed)
    mapping(address => bool) public targetAllowed;

    error NotOwner();

    constructor(address executor_, address signer_, uint32 maxVerdictAge_) {
        owner = msg.sender;
        executor = executor_;
        naysayerSigner = signer_;
        maxVerdictAge = maxVerdictAge_;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("Naysayer"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    function setRule(address token, uint256 cap, address target, bool allowed) external {
        if (msg.sender != owner) revert NotOwner();
        maxTransfer[token] = cap;
        targetAllowed[target] = allowed;
    }

    function execute(Intent calldata it, Verdict calldata v, bytes calldata sig)
        external
        returns (bool, uint8)
    {
        bytes32 ih = it.hash();
        uint8 r = _check(it, ih, v, sig);
        if (r == Reason.OK) {
            try IERC20Min(it.tokenIn).transfer(it.target, it.amountIn) returns (bool ok) {
                if (!ok) r = Reason.SWAP_FAILED;
            } catch {
                r = Reason.SWAP_FAILED;
            }
        }
        if (r == Reason.OK) nonce = it.nonce + 1;
        emit Decision(ih, r == Reason.OK, r, v.hcsSeq, it.amountIn, r == Reason.OK ? it.amountIn : 0);
        return (r == Reason.OK, r);
    }

    function _check(Intent calldata it, bytes32 ih, Verdict calldata v, bytes calldata sig)
        private
        view
        returns (uint8)
    {
        if (msg.sender != executor) return Reason.NOT_EXECUTOR;
        uint256 cap = maxTransfer[it.tokenIn];
        if (it.kind != KIND_TRANSFER || cap == 0) return Reason.TOKEN_NOT_ALLOWLISTED;
        if (!targetAllowed[it.target]) return Reason.TARGET_NOT_ALLOWLISTED;
        if (it.amountIn == 0 || it.amountIn > cap) return Reason.OVER_TRADE_CAP;
        if (block.timestamp > it.deadline) return Reason.EXPIRED;
        if (it.nonce != nonce) return Reason.BAD_NONCE;
        if (sig.length == 0) return Reason.VERDICT_MISSING;
        if (sig.length != 65 || v.intentHash != ih) return Reason.VERDICT_INVALID;
        if (v.issuedAt > block.timestamp || block.timestamp - v.issuedAt > maxVerdictAge) {
            return Reason.VERDICT_INVALID;
        }
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, v.hash()));
        uint8 vv = uint8(sig[64]);
        if (vv < 27) vv += 27;
        if (ecrecover(digest, vv, bytes32(sig[0:32]), bytes32(sig[32:64])) != naysayerSigner) {
            return Reason.VERDICT_INVALID;
        }
        if (!v.granted) return v.reason == Reason.OK ? Reason.CRITIC_REFUSED : v.reason;
        return Reason.OK;
    }
}

/// @notice Test token for the Signet demo (contracts on SatVM cannot hold native BTC yet).
contract TestNay {
    string public constant name = "Naysayer Test Token";
    string public constant symbol = "tNAY";
    uint8 public constant decimals = 6;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    event Transfer(address indexed from, address indexed to, uint256 value);

    constructor(address to, uint256 amount) {
        totalSupply = amount;
        balanceOf[to] = amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }
}
