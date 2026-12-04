// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Verdict} from "./NaysayerTypes.sol";
import {IERC20Min, IVerdictDomain} from "./interfaces/External.sol";

/// @title NaysayerBond
/// @notice Skin in the game. Naysayer locks part of what it earns here. If it signs GRANTED for an intent and the
/// vault then cannot execute it (the swap fails), the vault claims a fixed payout for its executor from this bond.
/// A wrong "yes" costs Naysayer money; a "no" never does.
///
/// Rules:
///  - only vaults the owner has covered can claim (a claim is made from inside `NaysayerVault.execute`);
///  - the bond re-checks the ruling itself: signed by Naysayer's verdict key for that vault's EIP-712 domain,
///    GRANTED, and matching the intent hash;
///  - one payout per ledger entry (HCS sequence number);
///  - the owner can add to the bond at any time, but withdrawals wait out a delay, so the bond cannot be pulled
///    the moment a claim is coming.
contract NaysayerBond {
    event BondPaid(bytes32 indexed intentHash, uint64 indexed hcsSeq, address indexed to, uint256 amount);
    event VaultCovered(address indexed vault, bool covered);
    event PayoutSet(uint256 payout);
    event WithdrawalRequested(uint256 amount, uint64 availableAt);
    event Withdrawn(uint256 amount, address to);
    event Associated(address indexed token, int64 responseCode);

    address public immutable owner;
    address public immutable naysayerSigner;
    address public immutable token; // the fee asset (USDC), so revenue can be bonded directly
    uint32 public immutable withdrawDelay;

    uint256 public payout; // paid per failed GRANTED ruling
    uint256 public totalPaid;
    uint256 public claims;
    mapping(address => bool) public covered;
    mapping(uint64 => bool) public paidForSeq;

    uint256 public pendingWithdrawal;
    uint64 public withdrawalAvailableAt;

    error NotOwner();
    error NotCovered();
    error AlreadyPaid();
    error BadRuling();
    error TooEarly();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address signer_, address token_, uint256 payout_, uint32 withdrawDelay_) {
        owner = msg.sender;
        naysayerSigner = signer_;
        token = token_;
        payout = payout_;
        withdrawDelay = withdrawDelay_;
    }

    function setCovered(address vault, bool isCovered) external onlyOwner {
        covered[vault] = isCovered;
        emit VaultCovered(vault, isCovered);
    }

    function setPayout(uint256 payout_) external onlyOwner {
        payout = payout_;
        emit PayoutSet(payout_);
    }

    /// @notice Hedera only: associate this contract with the HTS bond token.
    function associate() external onlyOwner returns (int64 rc) {
        (bool ok, bytes memory ret) = address(0x167)
            .call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
        rc = ok && ret.length >= 32 ? abi.decode(ret, (int64)) : int64(21);
        emit Associated(token, rc);
    }

    function balance() external view returns (uint256) {
        return IERC20Min(token).balanceOf(address(this));
    }

    /// @notice Called by a covered vault when a GRANTED ruling's swap failed. Reverts are caught by the vault.
    function claim(bytes32 intentHash, Verdict calldata v, bytes calldata sig, address to) external {
        if (!covered[msg.sender]) revert NotCovered();
        if (paidForSeq[v.hcsSeq]) revert AlreadyPaid();
        if (!v.granted || v.intentHash != intentHash || sig.length != 65) revert BadRuling();
        bytes32 digest = IVerdictDomain(msg.sender).verdictDigest(v);
        uint8 vv = uint8(sig[64]);
        if (vv < 27) vv += 27;
        if (ecrecover(digest, vv, bytes32(sig[0:32]), bytes32(sig[32:64])) != naysayerSigner) {
            revert BadRuling();
        }

        paidForSeq[v.hcsSeq] = true;
        totalPaid += payout;
        claims += 1;
        IERC20Min(token).transfer(to, payout);
        emit BondPaid(intentHash, v.hcsSeq, to, payout);
    }

    function requestWithdrawal(uint256 amount) external onlyOwner {
        pendingWithdrawal = amount;
        withdrawalAvailableAt = uint64(block.timestamp) + withdrawDelay;
        emit WithdrawalRequested(amount, withdrawalAvailableAt);
    }

    function withdraw(address to) external onlyOwner {
        if (pendingWithdrawal == 0 || block.timestamp < withdrawalAvailableAt) revert TooEarly();
        uint256 amount = pendingWithdrawal;
        pendingWithdrawal = 0;
        IERC20Min(token).transfer(to, amount);
        emit Withdrawn(amount, to);
    }
}
