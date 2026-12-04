// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Verdict} from "../NaysayerTypes.sol";

interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @notice Chainlink AggregatorV3 (subset).
interface IAggregatorV3 {
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
    function decimals() external view returns (uint8);
}

/// @notice SaucerSwap V2 SwapRouter (Uniswap V3 periphery, with deadline). Selector 0x414bf389.
interface ISwapRouterV3 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params)
        external
        payable
        returns (uint256 amountOut);
}

/// @notice Naysayer's bond: pays when a ruling it GRANTED could not be executed.
interface IBondPool {
    function claim(bytes32 intentHash, Verdict calldata v, bytes calldata sig, address to) external;
}

interface IVerdictDomain {
    function verdictDigest(Verdict calldata v) external view returns (bytes32);
}
