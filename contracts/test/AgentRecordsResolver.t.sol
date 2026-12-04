// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AgentRecordsResolver} from "../src/ens/AgentRecordsResolver.sol";

contract AgentRecordsResolverTest is Test {
    AgentRecordsResolver r;
    bytes32 node = keccak256("node");

    function setUp() public {
        r = new AgentRecordsResolver(address(this));
    }

    function test_ownerSetsAndAnyoneReads() public {
        r.setText(node, "agent-endpoint[web]", "https://example.test");
        vm.prank(address(0xBEEF));
        assertEq(r.text(node, "agent-endpoint[web]"), "https://example.test");
        assertEq(r.text(node, "missing"), "");
    }

    function test_onlyOwnerWrites() public {
        vm.prank(address(0xBEEF));
        vm.expectRevert(AgentRecordsResolver.NotOwner.selector);
        r.setText(node, "url", "x");
    }

    function test_interfaces() public view {
        assertTrue(r.supportsInterface(0x01ffc9a7));
        assertTrue(r.supportsInterface(0x59d1d43c));
        assertFalse(r.supportsInterface(0xffffffff));
    }
}
