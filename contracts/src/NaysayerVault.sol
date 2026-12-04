// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {
    Intent,
    Verdict,
    Params,
    Reason,
    IntentLib,
    KIND_SWAP_EXACT_IN,
    KIND_TRANSFER
} from "./NaysayerTypes.sol";
import {IERC20Min, IAggregatorV3, ISwapRouterV3, IBondPool} from "./interfaces/External.sol";

/// @title NaysayerVault
/// @notice Holds an agent's tokens and executes its intents only inside the owner's mandate,
/// and (optionally) only with a fresh GRANTED verdict signed by Naysayer.
/// A policy refusal NEVER reverts: it emits Decision(false, reason) and returns, so every
/// refusal is a real, inspectable transaction.
contract NaysayerVault {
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
    event ParamsUpdated(bytes32 paramsHash);
    event TokenRule(address indexed token, bool allowed, uint256 maxTradeIn, uint256 maxDailyIn);
    event TargetRule(address indexed target, bool allowed);
    event Paused(bool paused);
    event Associated(address indexed token, int64 responseCode);
    event BondPoolSet(address pool);

    address public immutable owner;
    bytes32 public immutable DOMAIN_SEPARATOR;

    Params public params;
    uint8 public oracleDecimals;
    bool public paused;
    uint256 public nonce;
    uint64 public lastExecutedAt;

    mapping(address => bool) public tokenAllowed;
    mapping(address => bool) public targetAllowed;
    mapping(address => uint256) public maxTradeIn;
    mapping(address => uint256) public maxDailyIn;
    mapping(address => mapping(uint256 => uint256)) public spentOnDay; // token => utc day => amount

    /// @notice Optional bond pool. When a GRANTED ruling is followed by a failed swap, the vault claims
    /// compensation for its executor from Naysayer's bond (see NaysayerBond).
    address public bondPool;

    uint256 private _lock = 1;

    error NotOwner();
    error Reentrant();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrant();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(address owner_) {
        owner = owner_;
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

    // ------------------------------------------------------------------ owner

    function setParams(Params calldata p) external onlyOwner {
        params = p;
        oracleDecimals = p.oracle == address(0) ? 0 : IAggregatorV3(p.oracle).decimals();
        emit ParamsUpdated(keccak256(abi.encode(p)));
    }

    function setToken(address token, bool allowed, uint256 maxTrade, uint256 maxDaily) external onlyOwner {
        tokenAllowed[token] = allowed;
        maxTradeIn[token] = maxTrade;
        maxDailyIn[token] = maxDaily;
        emit TokenRule(token, allowed, maxTrade, maxDaily);
    }

    function setTarget(address target, bool allowed) external onlyOwner {
        targetAllowed[target] = allowed;
        emit TargetRule(target, allowed);
    }

    function setBondPool(address pool) external onlyOwner {
        bondPool = pool;
        emit BondPoolSet(pool);
    }

    function pause(bool p) external onlyOwner {
        paused = p;
        emit Paused(p);
    }

    function withdraw(address token, uint256 amount, address to) external onlyOwner {
        IERC20Min(token).transfer(to, amount);
    }

    /// @notice Hedera only: associate this contract with an HTS token via the HTS precompile (0x167).
    function associate(address token) external onlyOwner returns (int64 rc) {
        (bool ok, bytes memory ret) = address(0x167)
            .call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
        rc = ok && ret.length >= 32 ? abi.decode(ret, (int64)) : int64(21); // 21 = UNKNOWN
        emit Associated(token, rc);
    }

    // ------------------------------------------------------------------ views

    function intentHash(Intent calldata it) external pure returns (bytes32) {
        return it.hash();
    }

    function verdictDigest(Verdict calldata v) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, v.hash()));
    }

    /// @notice Oracle-implied output for a swap of `amountIn` (0 if not the configured pair or feed unusable).
    function oracleOut(address tokenIn, address tokenOut, uint256 amountIn) public view returns (uint256) {
        (uint8 r, uint256 price) = _readOracle();
        if (r != Reason.OK) return 0;
        return _oracleOut(tokenIn, tokenOut, amountIn, price);
    }

    /// @notice On-chain checks only (no caller, no verdict, no state). The guard API calls this.
    function preview(Intent calldata it) external view returns (bool allowed, uint8 reason) {
        if (paused) return (false, Reason.PAUSED);
        reason = _check(it);
        allowed = reason == Reason.OK;
    }

    // ------------------------------------------------------------------ execute

    function execute(Intent calldata it, Verdict calldata v, bytes calldata sig)
        external
        nonReentrant
        returns (bool allowed, uint8 reason)
    {
        bytes32 ih = it.hash();
        if (paused) return _deny(ih, Reason.PAUSED, v.hcsSeq, it.amountIn);
        if (msg.sender != params.executor) return _deny(ih, Reason.NOT_EXECUTOR, v.hcsSeq, it.amountIn);

        reason = _check(it);
        if (reason != Reason.OK) return _deny(ih, reason, v.hcsSeq, it.amountIn);

        if (params.requireVerdict) {
            reason = _checkVerdict(ih, v, sig);
            if (reason != Reason.OK) return _deny(ih, reason, v.hcsSeq, it.amountIn);
        }

        uint256 amountOut;
        if (it.kind == KIND_SWAP_EXACT_IN) {
            bool ok;
            (ok, amountOut) = _swap(it);
            if (!ok) {
                // Naysayer granted this and it could not be executed: its bond pays the executor. Never reverts.
                if (params.requireVerdict && bondPool != address(0)) {
                    try IBondPool(bondPool).claim(ih, v, sig, msg.sender) {} catch {}
                }
                return _deny(ih, Reason.SWAP_FAILED, v.hcsSeq, it.amountIn);
            }
        } else {
            // TRANSFER: target is an allowlisted recipient.
            try IERC20Min(it.tokenIn).transfer(it.target, it.amountIn) returns (bool ok) {
                if (!ok) return _deny(ih, Reason.SWAP_FAILED, v.hcsSeq, it.amountIn);
            } catch {
                return _deny(ih, Reason.SWAP_FAILED, v.hcsSeq, it.amountIn);
            }
        }

        // Effects only on success: replay protection, daily cap, cooldown.
        nonce = it.nonce + 1;
        spentOnDay[it.tokenIn][block.timestamp / 1 days] += it.amountIn;
        lastExecutedAt = uint64(block.timestamp);
        emit Decision(ih, true, Reason.OK, v.hcsSeq, it.amountIn, amountOut);
        return (true, Reason.OK);
    }

    // ------------------------------------------------------------------ internals

    function _deny(bytes32 ih, uint8 reason, uint64 hcsSeq, uint256 amountIn) private returns (bool, uint8) {
        emit Decision(ih, false, reason, hcsSeq, amountIn, 0);
        return (false, reason);
    }

    /// Fixed order, cheapest first; the first failure wins.
    function _check(Intent calldata it) private view returns (uint8) {
        Params storage p = params;
        bool isSwap = it.kind == KIND_SWAP_EXACT_IN;
        if (it.kind > KIND_TRANSFER) return Reason.TOKEN_NOT_ALLOWLISTED;
        if (!tokenAllowed[it.tokenIn]) return Reason.TOKEN_NOT_ALLOWLISTED;
        if (isSwap && !tokenAllowed[it.tokenOut]) return Reason.TOKEN_NOT_ALLOWLISTED;
        if (!targetAllowed[it.target]) return Reason.TARGET_NOT_ALLOWLISTED;
        if (it.amountIn == 0 || it.amountIn > maxTradeIn[it.tokenIn]) return Reason.OVER_TRADE_CAP;
        if (spentOnDay[it.tokenIn][block.timestamp / 1 days] + it.amountIn > maxDailyIn[it.tokenIn]) {
            return Reason.OVER_DAILY_CAP;
        }
        if (isSwap) {
            (uint8 r, uint256 price) = _readOracle();
            if (r != Reason.OK) return r;
            uint256 implied = _oracleOut(it.tokenIn, it.tokenOut, it.amountIn, price);
            if (implied == 0) return Reason.TOKEN_NOT_ALLOWLISTED; // not the configured pair
            uint256 floor_ = implied * (10_000 - p.maxSlippageBps) / 10_000;
            if (it.minAmountOut < floor_) return Reason.SLIPPAGE_TOO_LOOSE;
        }
        if (lastExecutedAt != 0 && block.timestamp < uint256(lastExecutedAt) + p.cooldown) {
            return Reason.COOLDOWN;
        }
        if (block.timestamp > it.deadline) return Reason.EXPIRED;
        if (it.nonce != nonce) return Reason.BAD_NONCE;
        return Reason.OK;
    }

    function _readOracle() private view returns (uint8 reason, uint256 price) {
        address o = params.oracle;
        if (o == address(0)) return (Reason.FEED_INVALID, 0);
        try IAggregatorV3(o).latestRoundData() returns (
            uint80 roundId, int256 answer, uint256, uint256 updatedAt, uint80 answeredInRound
        ) {
            if (answer <= 0 || updatedAt == 0 || answeredInRound < roundId || updatedAt > block.timestamp) {
                return (Reason.FEED_INVALID, 0);
            }
            if (block.timestamp - updatedAt > params.maxOracleAge) return (Reason.FEED_STALE, 0);
            return (Reason.OK, uint256(answer));
        } catch {
            return (Reason.FEED_INVALID, 0);
        }
    }

    function _oracleOut(address tokenIn, address tokenOut, uint256 amountIn, uint256 price)
        private
        view
        returns (uint256)
    {
        Params storage p = params;
        uint256 bd = 10 ** p.baseDecimals;
        uint256 qd = 10 ** p.quoteDecimals;
        uint256 od = 10 ** oracleDecimals;
        if (tokenIn == p.baseToken && tokenOut == p.quoteToken) return amountIn * price * qd / (bd * od);
        if (tokenIn == p.quoteToken && tokenOut == p.baseToken) return amountIn * bd * od / (price * qd);
        return 0;
    }

    function _checkVerdict(bytes32 ih, Verdict calldata v, bytes calldata sig) private view returns (uint8) {
        if (sig.length == 0) return Reason.VERDICT_MISSING;
        if (sig.length != 65) return Reason.VERDICT_INVALID;
        if (v.intentHash != ih) return Reason.VERDICT_INVALID;
        if (v.issuedAt > block.timestamp || block.timestamp - v.issuedAt > params.maxVerdictAge) {
            return Reason.VERDICT_INVALID;
        }
        if (_recover(verdictDigest(v), sig) != params.naysayerSigner) return Reason.VERDICT_INVALID;
        // A valid, signed DENIED verdict is enforced with Naysayer's own reason.
        if (!v.granted) return v.reason == Reason.OK ? Reason.CRITIC_REFUSED : v.reason;
        return Reason.OK;
    }

    function _recover(bytes32 digest, bytes calldata sig) private pure returns (address) {
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (v < 27) v += 27;
        // Reject malleable signatures (EIP-2).
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) {
            return address(0);
        }
        if (v != 27 && v != 28) return address(0);
        return ecrecover(digest, v, r, s);
    }

    function _swap(Intent calldata it) private returns (bool ok, uint256 amountOut) {
        IERC20Min(it.tokenIn).approve(it.target, it.amountIn);
        ISwapRouterV3.ExactInputSingleParams memory sp = ISwapRouterV3.ExactInputSingleParams({
            tokenIn: it.tokenIn,
            tokenOut: it.tokenOut,
            fee: it.poolFee,
            recipient: address(this),
            deadline: it.deadline,
            amountIn: it.amountIn,
            amountOutMinimum: it.minAmountOut, // already >= oracle floor (checked above)
            sqrtPriceLimitX96: 0
        });
        try ISwapRouterV3(it.target).exactInputSingle(sp) returns (uint256 out) {
            return (true, out);
        } catch {
            IERC20Min(it.tokenIn).approve(it.target, 0);
            return (false, 0);
        }
    }
}
