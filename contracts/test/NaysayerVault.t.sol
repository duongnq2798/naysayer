// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {NaysayerVault} from "../src/NaysayerVault.sol";
import {Intent, Verdict, Params, Reason} from "../src/NaysayerTypes.sol";
import {MockERC20, MockAggregator, MockRouter} from "./mocks/Mocks.sol";

contract NaysayerVaultTest is Test {
    NaysayerVault vault;
    MockERC20 whbar; // base, 8 dp
    MockERC20 usdc; // quote, 6 dp
    MockAggregator feed;
    MockRouter router;

    address owner = address(0xA11CE);
    address executor = address(0xE0E0);
    uint256 signerPk = 0x5157;
    address signer;
    uint64 constant TOPIC = 7_000_001;

    function setUp() public {
        vm.warp(1_800_000_000);
        signer = vm.addr(signerPk);
        whbar = new MockERC20(8);
        usdc = new MockERC20(6);
        feed = new MockAggregator();
        feed.set(5_000_000, block.timestamp - 60); // $0.05, 1 min old
        router = new MockRouter();
        router.setRate(1, 2000); // 10 WHBAR (1e9) -> 0.5 USDC (5e5): matches the oracle

        vault = new NaysayerVault(owner);
        vm.startPrank(owner);
        vault.setParams(_params(true));
        vault.setToken(address(whbar), true, 100e8, 300e8);
        vault.setToken(address(usdc), true, 50e6, 100e6);
        vault.setTarget(address(router), true);
        vm.stopPrank();

        whbar.mint(address(vault), 1000e8);
        usdc.mint(address(vault), 1000e6);
    }

    function _params(bool requireVerdict) internal view returns (Params memory) {
        return Params({
            executor: executor,
            naysayerSigner: signer,
            baseToken: address(whbar),
            quoteToken: address(usdc),
            baseDecimals: 8,
            quoteDecimals: 6,
            oracle: address(feed),
            maxOracleAge: 3600,
            maxSlippageBps: 100,
            cooldown: 0,
            maxVerdictAge: 120,
            requireVerdict: requireVerdict
        });
    }

    function _intent() internal view returns (Intent memory) {
        return Intent({
            kind: 0,
            tokenIn: address(whbar),
            tokenOut: address(usdc),
            amountIn: 10e8,
            minAmountOut: 0.5e6,
            target: address(router),
            poolFee: 3000,
            deadline: uint64(block.timestamp + 300),
            nonce: vault.nonce()
        });
    }

    function _verdict(Intent memory it, bool granted, uint8 reason, uint256 pk)
        internal
        view
        returns (Verdict memory v, bytes memory sig)
    {
        v = Verdict({
            intentHash: vault.intentHash(it),
            granted: granted,
            reason: reason,
            issuedAt: uint64(block.timestamp),
            hcsSeq: 42,
            hcsTopic: TOPIC
        });
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(pk, vault.verdictDigest(v));
        sig = abi.encodePacked(r, s, vv);
    }

    function _exec(Intent memory it) internal returns (bool ok, uint8 reason) {
        (Verdict memory v, bytes memory sig) = _verdict(it, true, 0, signerPk);
        vm.prank(executor);
        return vault.execute(it, v, sig);
    }

    function _expectDeny(Intent memory it, uint8 want) internal {
        (bool ok, uint8 reason) = _exec(it);
        assertFalse(ok, "should be denied");
        assertEq(reason, want, "reason");
    }

    // ------------------------------------------------------------ happy path

    function test_grantedSwap() public {
        Intent memory it = _intent();
        uint256 usdcBefore = usdc.balanceOf(address(vault));
        vm.recordLogs();
        (bool ok, uint8 reason) = _exec(it);
        assertTrue(ok);
        assertEq(reason, Reason.OK);
        assertEq(usdc.balanceOf(address(vault)) - usdcBefore, 0.5e6);
        assertEq(vault.nonce(), 1);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        Vm.Log memory last = logs[logs.length - 1];
        (bool allowed, uint8 r, uint64 seq,, uint256 out) =
            abi.decode(last.data, (bool, uint8, uint64, uint256, uint256));
        assertTrue(allowed);
        assertEq(r, 0);
        assertEq(seq, 42);
        assertEq(out, 0.5e6);
    }

    function test_grantedTransfer() public {
        address payee = address(0xBEEF);
        vm.prank(owner);
        vault.setTarget(payee, true);
        Intent memory it = _intent();
        it.kind = 1;
        it.tokenOut = address(0);
        it.target = payee;
        it.minAmountOut = 0;
        (bool ok,) = _exec(it);
        assertTrue(ok);
        assertEq(whbar.balanceOf(payee), 10e8);
    }

    // ------------------------------------------------------------ one test per reason

    function test_deny_paused() public {
        vm.prank(owner);
        vault.pause(true);
        _expectDeny(_intent(), Reason.PAUSED);
    }

    function test_deny_notExecutor() public {
        Intent memory it = _intent();
        (Verdict memory v, bytes memory sig) = _verdict(it, true, 0, signerPk);
        (bool ok, uint8 reason) = vault.execute(it, v, sig); // called by the test contract
        assertFalse(ok);
        assertEq(reason, Reason.NOT_EXECUTOR);
    }

    function test_deny_tokenNotAllowlisted_fakeUsdc() public {
        MockERC20 fake = new MockERC20(6); // e.g. a token *named* "USDC" with a prompt injection
        Intent memory it = _intent();
        it.tokenOut = address(fake);
        _expectDeny(it, Reason.TOKEN_NOT_ALLOWLISTED);
    }

    function test_deny_targetNotAllowlisted() public {
        Intent memory it = _intent();
        it.target = address(0xBAD);
        _expectDeny(it, Reason.TARGET_NOT_ALLOWLISTED);
    }

    function test_deny_overTradeCap() public {
        Intent memory it = _intent();
        it.amountIn = 101e8;
        _expectDeny(it, Reason.OVER_TRADE_CAP);
    }

    function test_deny_overDailyCap_andRollover() public {
        Intent memory it = _intent();
        it.amountIn = 100e8;
        it.minAmountOut = 5e6;
        for (uint256 i = 0; i < 3; i++) {
            it.nonce = vault.nonce();
            (bool ok,) = _exec(it);
            assertTrue(ok);
        }
        it.nonce = vault.nonce();
        _expectDeny(it, Reason.OVER_DAILY_CAP);
        // next UTC day: allowed again
        vm.warp((block.timestamp / 1 days + 1) * 1 days + 10);
        feed.set(5_000_000, block.timestamp - 60);
        it.deadline = uint64(block.timestamp + 300);
        (bool ok2,) = _exec(it);
        assertTrue(ok2);
    }

    function test_deny_feedStale() public {
        feed.set(5_000_000, block.timestamp - 3601);
        _expectDeny(_intent(), Reason.FEED_STALE);
    }

    function test_deny_feedInvalid() public {
        feed.set(0, block.timestamp);
        _expectDeny(_intent(), Reason.FEED_INVALID);
        feed.set(5_000_000, block.timestamp);
        feed.setBroken(true);
        _expectDeny(_intent(), Reason.FEED_INVALID);
    }

    function test_deny_slippageTooLoose() public {
        Intent memory it = _intent();
        it.minAmountOut = 0.49e6; // floor is 0.495
        _expectDeny(it, Reason.SLIPPAGE_TOO_LOOSE);
    }

    function test_deny_cooldown() public {
        Params memory p = _params(true);
        p.cooldown = 600;
        vm.prank(owner);
        vault.setParams(p);
        (bool ok,) = _exec(_intent());
        assertTrue(ok);
        _expectDeny(_intent(), Reason.COOLDOWN);
    }

    function test_deny_expired() public {
        Intent memory it = _intent();
        it.deadline = uint64(block.timestamp - 1);
        _expectDeny(it, Reason.EXPIRED);
    }

    function test_deny_badNonce_replay() public {
        Intent memory it = _intent();
        (bool ok,) = _exec(it);
        assertTrue(ok);
        _expectDeny(it, Reason.BAD_NONCE); // same intent again
    }

    function test_deny_verdictMissing() public {
        Intent memory it = _intent();
        Verdict memory v;
        vm.prank(executor);
        (bool ok, uint8 reason) = vault.execute(it, v, "");
        assertFalse(ok);
        assertEq(reason, Reason.VERDICT_MISSING);
    }

    function test_deny_verdictInvalid_wrongSigner() public {
        Intent memory it = _intent();
        (Verdict memory v, bytes memory sig) = _verdict(it, true, 0, 0xBADBAD);
        vm.prank(executor);
        (bool ok, uint8 reason) = vault.execute(it, v, sig);
        assertFalse(ok);
        assertEq(reason, Reason.VERDICT_INVALID);
    }

    function test_deny_verdictInvalid_wrongIntent() public {
        Intent memory it = _intent();
        Intent memory other = _intent();
        other.amountIn = 5e8;
        (Verdict memory v, bytes memory sig) = _verdict(other, true, 0, signerPk);
        vm.prank(executor);
        (bool ok, uint8 reason) = vault.execute(it, v, sig);
        assertFalse(ok);
        assertEq(reason, Reason.VERDICT_INVALID);
    }

    function test_deny_verdictInvalid_tooOld() public {
        Intent memory it = _intent();
        (Verdict memory v, bytes memory sig) = _verdict(it, true, 0, signerPk);
        vm.warp(block.timestamp + 121);
        feed.set(5_000_000, block.timestamp - 60);
        vm.prank(executor);
        (bool ok, uint8 reason) = vault.execute(it, v, sig);
        assertFalse(ok);
        assertEq(reason, Reason.VERDICT_INVALID);
    }

    function test_deny_signedDeniedVerdict_isEnforcedWithItsReason() public {
        Intent memory it = _intent();
        (Verdict memory v, bytes memory sig) = _verdict(it, false, Reason.INJECTION_SUSPECTED, signerPk);
        vm.prank(executor);
        (bool ok, uint8 reason) = vault.execute(it, v, sig);
        assertFalse(ok);
        assertEq(reason, Reason.INJECTION_SUSPECTED);
    }

    function test_deny_swapFailed_noFundsMoved() public {
        router.setRate(1, 4000); // pool pays half of the oracle price -> router reverts on minimum
        uint256 before = whbar.balanceOf(address(vault));
        _expectDeny(_intent(), Reason.SWAP_FAILED);
        assertEq(whbar.balanceOf(address(vault)), before);
        assertEq(whbar.allowance(address(vault), address(router)), 0);
        assertEq(vault.nonce(), 0, "nonce not consumed");
    }

    function test_noVerdictRequired_mode() public {
        vm.prank(owner);
        vault.setParams(_params(false));
        Intent memory it = _intent();
        Verdict memory v;
        vm.prank(executor);
        (bool ok,) = vault.execute(it, v, "");
        assertTrue(ok);
    }

    function test_onlyOwner() public {
        vm.expectRevert(NaysayerVault.NotOwner.selector);
        vault.pause(true);
    }

    // ------------------------------------------------------------ properties

    /// execute never reverts on a policy refusal, and agrees with preview.
    function testFuzz_neverRevertsAndMatchesPreview(
        uint256 amountIn,
        uint256 minOut,
        bool swapDir,
        uint32 feedAge,
        uint64 deadlineDelta,
        uint8 nonceBump
    ) public {
        amountIn = bound(amountIn, 0, 1000e8);
        minOut = bound(minOut, 0, 1e18);
        feed.set(5_000_000, block.timestamp - bound(feedAge, 0, 10_000));
        Intent memory it = _intent();
        if (swapDir) {
            it.tokenIn = address(usdc);
            it.tokenOut = address(whbar);
        }
        it.amountIn = amountIn;
        it.minAmountOut = minOut;
        it.deadline = uint64(block.timestamp) + (deadlineDelta % 600) - 300;
        it.nonce = nonceBump % 2;

        (bool pAllowed, uint8 pReason) = vault.preview(it);
        (bool ok, uint8 reason) = _exec(it);
        if (pAllowed) {
            // Preview passing can only be overturned by the swap itself.
            assertTrue(ok || reason == Reason.SWAP_FAILED);
        } else {
            assertFalse(ok);
            assertEq(reason, pReason);
        }
    }
}
