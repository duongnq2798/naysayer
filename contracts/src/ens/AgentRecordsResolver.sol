// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title AgentRecordsResolver
/// @notice A minimal ENS text resolver for an agent's records (ENSIP-26 `agent-endpoint[...]`, `agent-context`, ...).
/// ENSv2's PublicResolverV2 on Sepolia only authorises names known to the legacy NameWrapper, so a name registered
/// fresh on v2 needs its own resolver. Only the owner can write; anyone can read through the Universal Resolver.
contract AgentRecordsResolver {
    address public owner;
    mapping(bytes32 node => mapping(string key => string value)) private _text;

    event TextChanged(bytes32 indexed node, string indexed indexedKey, string key, string value);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotOwner();

    constructor(address owner_) {
        owner = owner_;
        emit OwnershipTransferred(address(0), owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function transferOwnership(address to) external onlyOwner {
        emit OwnershipTransferred(owner, to);
        owner = to;
    }

    function setText(bytes32 node, string calldata key, string calldata value) public onlyOwner {
        _text[node][key] = value;
        emit TextChanged(node, key, key, value);
    }

    function setTexts(bytes32 node, string[] calldata keys, string[] calldata values) external onlyOwner {
        require(keys.length == values.length, "length");
        for (uint256 i = 0; i < keys.length; i++) {
            setText(node, keys[i], values[i]);
        }
    }

    /// @notice ITextResolver (EIP-634).
    function text(bytes32 node, string calldata key) external view returns (string memory) {
        return _text[node][key];
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 // ERC-165
            || id == 0x59d1d43c; // ITextResolver.text(bytes32,string)
    }
}
