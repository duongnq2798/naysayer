// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AgentFleetResolver} from "../src/ens/AgentFleetResolver.sol";

contract AgentFleetResolverTest is Test {
    AgentFleetResolver r;
    address owner = address(0xA11CE);
    address agent = address(0xB0B);
    bytes32 parent = keccak256("naysayer.eth");
    bytes32 child = keccak256("treasury.naysayer.eth");

    function setUp() public {
        r = new AgentFleetResolver(owner);
    }

    function test_ownerWritesAndWildcardResolveReadsTheSubnameNode() public {
        vm.prank(owner);
        r.setText(child, "description", "treasury agent");
        bytes memory call_ = abi.encodeWithSelector(0x59d1d43c, child, "description");
        bytes memory out = r.resolve(hex"", call_);
        assertEq(abi.decode(out, (string)), "treasury agent");
        // the parent's node is separate
        out = r.resolve(hex"", abi.encodeWithSelector(0x59d1d43c, parent, "description"));
        assertEq(abi.decode(out, (string)), "");
        assertTrue(r.supportsInterface(0x9061b923));
    }

    function test_operatorCanEditOnlyItsOwnNode() public {
        vm.prank(owner);
        r.setOperator(child, agent);
        vm.prank(agent);
        r.setText(child, "status", "running");
        assertEq(r.text(child, "status"), "running");
        vm.prank(agent);
        vm.expectRevert(AgentFleetResolver.NotAuthorised.selector);
        r.setText(parent, "naysayer.verdict-signer", "0xdead");
        // revoked
        vm.prank(owner);
        r.setOperator(child, address(0));
        vm.prank(agent);
        vm.expectRevert(AgentFleetResolver.NotAuthorised.selector);
        r.setText(child, "status", "again");
    }

    function test_strangerCannotWriteOrDelegate() public {
        vm.expectRevert(AgentFleetResolver.NotAuthorised.selector);
        r.setText(parent, "url", "x");
        vm.expectRevert(AgentFleetResolver.NotAuthorised.selector);
        r.setOperator(parent, address(this));
    }

    function test_resolveRejectsOtherSelectors() public {
        vm.expectRevert(abi.encodeWithSelector(AgentFleetResolver.Unsupported.selector, bytes4(0x3b3b57de)));
        r.resolve(hex"", abi.encodeWithSelector(0x3b3b57de, parent));
    }
}
