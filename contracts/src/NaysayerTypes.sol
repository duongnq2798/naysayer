// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Reason codes shared with the off-chain guard (packages/core/src/reasons.ts).
/// Codes >= 32 are off-chain only (critic), but a signed DENIED verdict can carry them
/// and the vault will emit them as the refusal reason.
library Reason {
    uint8 internal constant OK = 0;
    uint8 internal constant PAUSED = 1;
    uint8 internal constant NOT_EXECUTOR = 2;
    uint8 internal constant TOKEN_NOT_ALLOWLISTED = 3;
    uint8 internal constant TARGET_NOT_ALLOWLISTED = 4;
    uint8 internal constant OVER_TRADE_CAP = 5;
    uint8 internal constant OVER_DAILY_CAP = 6;
    uint8 internal constant FEED_STALE = 7;
    uint8 internal constant FEED_INVALID = 8;
    uint8 internal constant SLIPPAGE_TOO_LOOSE = 9;
    uint8 internal constant POOL_DRIFT = 10;
    uint8 internal constant COOLDOWN = 11;
    uint8 internal constant EXPIRED = 12;
    uint8 internal constant BAD_NONCE = 13;
    uint8 internal constant VERDICT_MISSING = 14;
    uint8 internal constant VERDICT_INVALID = 15;
    uint8 internal constant SWAP_FAILED = 16;
    uint8 internal constant CRITIC_REFUSED = 32;
    uint8 internal constant INJECTION_SUSPECTED = 33;
}

uint8 constant KIND_SWAP_EXACT_IN = 0;
uint8 constant KIND_TRANSFER = 1;

/// @notice What an agent wants the vault to do.
struct Intent {
    uint8 kind; // 0 = SWAP_EXACT_IN, 1 = TRANSFER
    address tokenIn;
    address tokenOut; // 0x0 for TRANSFER
    uint256 amountIn;
    uint256 minAmountOut; // agent's own floor (SWAP only)
    address target; // router (SWAP) or recipient (TRANSFER)
    uint24 poolFee; // SWAP only
    uint64 deadline; // unix seconds
    uint256 nonce; // must equal vault.nonce()
}

/// @notice Naysayer's signed answer. hcsSeq/hcsTopic bind it to the HCS message that recorded it.
struct Verdict {
    bytes32 intentHash;
    bool granted;
    uint8 reason;
    uint64 issuedAt;
    uint64 hcsSeq;
    uint64 hcsTopic; // topic entity number (shard 0, realm 0)
}

/// @notice Owner-set parameters. Token/target allowlists and caps live in mappings.
struct Params {
    address executor;
    address naysayerSigner;
    address baseToken; // priced by the oracle, e.g. WHBAR
    address quoteToken; // treated as USD, e.g. USDC
    uint8 baseDecimals;
    uint8 quoteDecimals;
    address oracle; // AggregatorV3: base/USD
    uint32 maxOracleAge;
    uint16 maxSlippageBps;
    uint32 cooldown;
    uint32 maxVerdictAge;
    bool requireVerdict;
}

library IntentLib {
    bytes32 internal constant INTENT_TYPEHASH = keccak256(
        "Intent(uint8 kind,address tokenIn,address tokenOut,uint256 amountIn,uint256 minAmountOut,address target,uint24 poolFee,uint64 deadline,uint256 nonce)"
    );
    bytes32 internal constant VERDICT_TYPEHASH = keccak256(
        "Verdict(bytes32 intentHash,bool granted,uint8 reason,uint64 issuedAt,uint64 hcsSeq,uint64 hcsTopic)"
    );

    function hash(Intent calldata it) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                INTENT_TYPEHASH,
                it.kind,
                it.tokenIn,
                it.tokenOut,
                it.amountIn,
                it.minAmountOut,
                it.target,
                it.poolFee,
                it.deadline,
                it.nonce
            )
        );
    }

    function hash(Verdict calldata v) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(VERDICT_TYPEHASH, v.intentHash, v.granted, v.reason, v.issuedAt, v.hcsSeq, v.hcsTopic)
        );
    }
}
