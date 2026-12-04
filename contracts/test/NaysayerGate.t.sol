// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NaysayerGate, TestNay} from "../src/tachi/NaysayerGate.sol";
import {Intent, Verdict, Reason, IntentLib} from "../src/NaysayerTypes.sol";

contract NaysayerGateTest is Test {
    NaysayerGate gate;
    TestNay token;
    address executor = address(0xE0E0);
    address payee = address(0xBEEF);
    uint256 signerPk = 0x5157;

    function setUp() public {
        vm.warp(1_800_000_000);
        gate = new NaysayerGate(executor, vm.addr(signerPk), 300);
        token = new TestNay(address(gate), 1_000e6);
        gate.setRule(address(token), 100e6, payee, true);
    }

    function _intent(uint256 amount) internal view returns (Intent memory) {
        return Intent(
            1, address(token), address(0), amount, 0, payee, 0, uint64(block.timestamp + 300), gate.nonce()
        );
    }

    function _hash(Intent memory it) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                IntentLib.INTENT_TYPEHASH,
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

    function _run(Intent memory it, bool granted, uint8 reason, uint256 pk)
        internal
        returns (bool ok, uint8 r)
    {
        Verdict memory v = Verdict(_hash(it), granted, reason, uint64(block.timestamp), 77, 11727107);
        bytes32 structHash = keccak256(
            abi.encode(
                IntentLib.VERDICT_TYPEHASH,
                v.intentHash,
                v.granted,
                v.reason,
                v.issuedAt,
                v.hcsSeq,
                v.hcsTopic
            )
        );
        (uint8 vv, bytes32 rr, bytes32 ss) =
            vm.sign(pk, keccak256(abi.encodePacked("\x19\x01", gate.DOMAIN_SEPARATOR(), structHash)));
        vm.prank(executor);
        return gate.execute(it, v, abi.encodePacked(rr, ss, vv));
    }

    function test_grantedTransfer() public {
        (bool ok,) = _run(_intent(10e6), true, 0, signerPk);
        assertTrue(ok);
        assertEq(token.balanceOf(payee), 10e6);
        assertEq(gate.nonce(), 1);
    }

    function test_deniedVerdictIsEnforcedWithItsReason() public {
        (bool ok, uint8 r) = _run(_intent(10e6), false, Reason.POOL_DRIFT, signerPk);
        assertFalse(ok);
        assertEq(r, Reason.POOL_DRIFT);
        assertEq(token.balanceOf(payee), 0);
    }

    function test_wrongSigner_overCap_badTarget() public {
        (, uint8 r1) = _run(_intent(10e6), true, 0, 0xBAD);
        assertEq(r1, Reason.VERDICT_INVALID);
        (, uint8 r2) = _run(_intent(101e6), true, 0, signerPk);
        assertEq(r2, Reason.OVER_TRADE_CAP);
        Intent memory it = _intent(10e6);
        it.target = address(0xBAD);
        (, uint8 r3) = _run(it, true, 0, signerPk);
        assertEq(r3, Reason.TARGET_NOT_ALLOWLISTED);
    }

    function test_replayIsRefused() public {
        Intent memory it = _intent(10e6);
        _run(it, true, 0, signerPk);
        (, uint8 r) = _run(it, true, 0, signerPk);
        assertEq(r, Reason.BAD_NONCE);
    }
}
