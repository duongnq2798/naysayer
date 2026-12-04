// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NaysayerVault} from "../src/NaysayerVault.sol";
import {NaysayerBond} from "../src/NaysayerBond.sol";
import {Intent, Verdict, Params, Reason} from "../src/NaysayerTypes.sol";
import {MockERC20, MockAggregator, MockRouter} from "./mocks/Mocks.sol";

contract NaysayerBondTest is Test {
    NaysayerVault vault;
    NaysayerBond bond;
    MockERC20 whbar;
    MockERC20 usdc;
    MockERC20 fee; // the bonded asset
    MockAggregator feed;
    MockRouter router;
    address owner = address(0xA11CE);
    address executor = address(0xE0E0);
    uint256 signerPk = 0x5157;

    function setUp() public {
        vm.warp(1_800_000_000);
        whbar = new MockERC20(8);
        usdc = new MockERC20(6);
        fee = new MockERC20(6);
        feed = new MockAggregator();
        feed.set(5_000_000, block.timestamp - 60);
        router = new MockRouter();
        router.setRate(1, 2000);
        vault = new NaysayerVault(owner);
        vm.startPrank(owner);
        vault.setParams(
            Params(
                executor,
                vm.addr(signerPk),
                address(whbar),
                address(usdc),
                8,
                6,
                address(feed),
                3600,
                100,
                0,
                120,
                true
            )
        );
        vault.setToken(address(whbar), true, 100e8, 300e8);
        vault.setToken(address(usdc), true, 50e6, 100e6);
        vault.setTarget(address(router), true);
        bond = new NaysayerBond(vm.addr(signerPk), address(fee), 50_000, 1 days);
        bond.setCovered(address(vault), true);
        vault.setBondPool(address(bond));
        vm.stopPrank();
        whbar.mint(address(vault), 5e8); // the vault holds only 5 WHBAR
        fee.mint(address(bond), 1e6); // 1 USDC bonded
    }

    function _run(uint256 amountIn, uint64 seq) internal returns (bool ok, uint8 reason) {
        Intent memory it = Intent(
            0,
            address(whbar),
            address(usdc),
            amountIn,
            amountIn / 2000,
            address(router),
            3000,
            uint64(block.timestamp + 300),
            vault.nonce()
        );
        Verdict memory v = Verdict(vault.intentHash(it), true, 0, uint64(block.timestamp), seq, 7);
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(signerPk, vault.verdictDigest(v));
        vm.prank(executor);
        return vault.execute(it, v, abi.encodePacked(r, s, vv));
    }

    function test_grantedButUnexecutable_bondPaysTheExecutor() public {
        // Naysayer granted a 10 WHBAR swap, but the vault only holds 5: the router's pull fails.
        (bool ok, uint8 reason) = _run(10e8, 31);
        assertFalse(ok);
        assertEq(reason, Reason.SWAP_FAILED);
        assertEq(fee.balanceOf(executor), 50_000, "executor compensated");
        assertEq(bond.totalPaid(), 50_000);
        assertEq(bond.claims(), 1);
        assertTrue(bond.paidForSeq(31));
    }

    function test_successfulSwap_paysNothing() public {
        (bool ok,) = _run(2e8, 32);
        assertTrue(ok);
        assertEq(fee.balanceOf(executor), 0);
    }

    function test_onePayoutPerLedgerEntry() public {
        _run(10e8, 33);
        _run(10e8, 33); // same HCS sequence number again
        assertEq(fee.balanceOf(executor), 50_000);
        assertEq(bond.claims(), 1);
    }

    function test_emptyBond_neverBlocksTheVault() public {
        vm.prank(owner);
        bond.requestWithdrawal(1e6);
        vm.warp(block.timestamp + 1 days);
        feed.set(5_000_000, block.timestamp - 60);
        vm.prank(owner);
        bond.withdraw(owner);
        (bool ok, uint8 reason) = _run(10e8, 34); // claim reverts inside the bond; the vault still answers
        assertFalse(ok);
        assertEq(reason, Reason.SWAP_FAILED);
        assertEq(fee.balanceOf(executor), 0);
    }

    function test_onlyCoveredVaultsCanClaim() public {
        Verdict memory v = Verdict(bytes32(uint256(1)), true, 0, uint64(block.timestamp), 35, 7);
        vm.expectRevert(NaysayerBond.NotCovered.selector);
        bond.claim(bytes32(uint256(1)), v, new bytes(65), address(this));
    }

    function test_withdrawalWaitsOutTheDelay() public {
        vm.startPrank(owner);
        bond.requestWithdrawal(1e6);
        vm.expectRevert(NaysayerBond.TooEarly.selector);
        bond.withdraw(owner);
        vm.warp(block.timestamp + 1 days);
        bond.withdraw(owner);
        vm.stopPrank();
        assertEq(fee.balanceOf(owner), 1e6);
    }

    function test_onlyOwnerManagesTheBond() public {
        vm.expectRevert(NaysayerBond.NotOwner.selector);
        bond.setPayout(1);
    }
}
