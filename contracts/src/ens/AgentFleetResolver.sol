// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title AgentFleetResolver
/// @notice One resolver for an agent's name and for the agents under it (`treasury.naysayer.eth`, ...).
/// - Text records per node, like AgentRecordsResolver.
/// - ENSIP-10 `resolve(name, data)`, so the Universal Resolver can answer for subnames that have no registry
///   entry of their own (wildcard resolution): the fleet is a subtree of the parent name.
/// - Per-node delegation: the owner can let one address (an agent's own key) edit the records of one name only.
contract AgentFleetResolver {
    address public owner;
    mapping(bytes32 node => mapping(string key => string value)) private _text;
    /// @notice The one address, besides the owner, that may edit a given node's records.
    mapping(bytes32 node => address operator) public operatorOf;

    event TextChanged(bytes32 indexed node, string indexed indexedKey, string key, string value);
    event OperatorChanged(bytes32 indexed node, address indexed operator);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotAuthorised();
    error Unsupported(bytes4 selector);

    constructor(address owner_) {
        owner = owner_;
        emit OwnershipTransferred(address(0), owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotAuthorised();
        _;
    }

    modifier canWrite(bytes32 node) {
        if (msg.sender != owner && msg.sender != operatorOf[node]) revert NotAuthorised();
        _;
    }

    function transferOwnership(address to) external onlyOwner {
        emit OwnershipTransferred(owner, to);
        owner = to;
    }

    /// @notice Delegate (or revoke, with address(0)) the right to edit one node's records.
    function setOperator(bytes32 node, address operator) external onlyOwner {
        operatorOf[node] = operator;
        emit OperatorChanged(node, operator);
    }

    function setText(bytes32 node, string calldata key, string calldata value) public canWrite(node) {
        _text[node][key] = value;
        emit TextChanged(node, key, key, value);
    }

    function setTexts(bytes32 node, string[] calldata keys, string[] calldata values) external canWrite(node) {
        require(keys.length == values.length, "length");
        for (uint256 i = 0; i < keys.length; i++) {
            setText(node, keys[i], values[i]);
        }
    }

    /// @notice ITextResolver (EIP-634).
    function text(bytes32 node, string calldata key) external view returns (string memory) {
        return _text[node][key];
    }

    /// @notice IExtendedResolver (ENSIP-10). `data` is an encoded resolver call; only `text(bytes32,string)` is served.
    /// The node inside `data` is the namehash of the full name being resolved, so subnames read their own records.
    function resolve(bytes calldata, bytes calldata data) external view returns (bytes memory) {
        bytes4 selector = bytes4(data[:4]);
        if (selector != 0x59d1d43c) revert Unsupported(selector);
        (bytes32 node, string memory key) = abi.decode(data[4:], (bytes32, string));
        return abi.encode(_text[node][key]);
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 // ERC-165
            || id == 0x59d1d43c // ITextResolver.text(bytes32,string)
            || id == 0x9061b923; // IExtendedResolver.resolve(bytes,bytes)
    }
}
