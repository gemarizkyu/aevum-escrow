// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice EIP-3009 (USDC-style) signed transfers. tUSD8 on Aevum implements this.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title Escrow
/// @notice Milestone-free escrow for freelance work, paid in tUSD8.
///         The client creates an escrow, funds it (approve + `fund`, or gasless via
///         EIP-3009 `fundWithAuthorization`), then either releases the funds to the
///         freelancer (`approveAndRelease`) or cancels for a refund (`cancel`).
///         After the deadline anyone can trigger the refund (`claimRefund`).
///         An escrow that was never funded can be voided with `cancelUnfunded`.
/// @dev The record struct is named `EscrowData` (not `Escrow`): Solidity forbids a
///      struct with the same name as its contract. The ABI tuple is unchanged.
contract Escrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Created,
        Funded,
        Released,
        Refunded,
        Cancelled
    }

    struct EscrowData {
        address client;
        address freelancer;
        uint256 amount;
        uint64 deadline;
        uint64 createdAt;
        State state;
        string description;
    }

    IERC20 public immutable token;

    mapping(bytes32 escrowId => EscrowData) private _escrows;

    event EscrowCreated(
        bytes32 indexed escrowId, address indexed client, address indexed freelancer, uint256 amount, uint64 deadline
    );
    event Funded(bytes32 indexed escrowId, address indexed client, uint256 amount);
    event Released(bytes32 indexed escrowId, address indexed freelancer, uint256 amount);
    event Refunded(bytes32 indexed escrowId, address indexed client, uint256 amount);
    event EscrowCancelled(bytes32 indexed escrowId);

    error ZeroAmount();
    error ZeroAddress();
    error EscrowExists(bytes32 escrowId);
    error UnknownEscrow(bytes32 escrowId);
    error NotClient();
    error WrongState(bytes32 escrowId, State state);
    error DeadlineNotPassed(bytes32 escrowId, uint64 deadline);
    error AmountMismatch(bytes32 escrowId, uint256 expected, uint256 actual);
    error FreelancerIsClient();
    error InvalidDeadline();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// @notice Create an escrow. The caller becomes the client. No funds move yet.
    function createEscrow(
        bytes32 escrowId,
        address freelancer,
        uint256 amount,
        uint64 deadline,
        string calldata description
    ) external {
        if (freelancer == address(0)) revert ZeroAddress();
        if (freelancer == msg.sender) revert FreelancerIsClient();
        if (amount == 0) revert ZeroAmount();
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (_escrows[escrowId].client != address(0)) revert EscrowExists(escrowId);
        _escrows[escrowId] = EscrowData({
            client: msg.sender,
            freelancer: freelancer,
            amount: amount,
            deadline: deadline,
            createdAt: uint64(block.timestamp),
            state: State.Created,
            description: description
        });
        emit EscrowCreated(escrowId, msg.sender, freelancer, amount, deadline);
    }

    /// @notice Fund a created escrow with tokens the client has approved to this contract.
    function fund(bytes32 escrowId) external nonReentrant {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (msg.sender != e.client) revert NotClient();
        if (e.state != State.Created) revert WrongState(escrowId, e.state);
        e.state = State.Funded;
        token.safeTransferFrom(e.client, address(this), e.amount);
        emit Funded(escrowId, e.client, e.amount);
    }

    /// @notice Fund a created escrow with an EIP-3009 `ReceiveWithAuthorization` signed by the client.
    /// @dev The signed nonce must be `authorizationNonce(escrowId)`. That ties the signature to
    ///      this escrow, so a relayer can't reuse it to fund a different escrow.
    ///      `to` in the signed message must be this contract.
    function fundWithAuthorization(
        bytes32 escrowId,
        address from,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (from != e.client) revert NotClient();
        if (amount != e.amount) revert AmountMismatch(escrowId, e.amount, amount);
        if (e.state != State.Created) revert WrongState(escrowId, e.state);
        e.state = State.Funded;
        bytes32 nonce = authorizationNonce(escrowId);
        IERC3009(address(token)).receiveWithAuthorization(
            from, address(this), amount, validAfter, validBefore, nonce, v, r, s
        );
        emit Funded(escrowId, e.client, amount);
    }

    /// @notice Release the escrowed funds to the freelancer. Client only, funded escrows only.
    function approveAndRelease(bytes32 escrowId) external nonReentrant {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (msg.sender != e.client) revert NotClient();
        if (e.state != State.Funded) revert WrongState(escrowId, e.state);
        e.state = State.Released;
        token.safeTransfer(e.freelancer, e.amount);
        emit Released(escrowId, e.freelancer, e.amount);
    }

    /// @notice Cancel a funded escrow before release; the funds go back to the client.
    function cancel(bytes32 escrowId) external nonReentrant {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (msg.sender != e.client) revert NotClient();
        if (e.state != State.Funded) revert WrongState(escrowId, e.state);
        e.state = State.Refunded;
        token.safeTransfer(e.client, e.amount);
        emit Refunded(escrowId, e.client, e.amount);
    }

    /// @notice After the deadline, anyone can trigger the refund of a funded escrow to the client.
    function claimRefund(bytes32 escrowId) external nonReentrant {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (e.state != State.Funded) revert WrongState(escrowId, e.state);
        if (block.timestamp <= e.deadline) revert DeadlineNotPassed(escrowId, e.deadline);
        e.state = State.Refunded;
        token.safeTransfer(e.client, e.amount);
        emit Refunded(escrowId, e.client, e.amount);
    }

    /// @notice Void an escrow that was never funded. Client only.
    function cancelUnfunded(bytes32 escrowId) external {
        EscrowData storage e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        if (msg.sender != e.client) revert NotClient();
        if (e.state != State.Created) revert WrongState(escrowId, e.state);
        e.state = State.Cancelled;
        emit EscrowCancelled(escrowId);
    }

    /// @notice The EIP-3009 nonce a client must sign to fund `escrowId` through this contract.
    function authorizationNonce(bytes32 escrowId) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), escrowId));
    }

    function escrowOf(bytes32 escrowId) external view returns (EscrowData memory) {
        EscrowData memory e = _escrows[escrowId];
        if (e.client == address(0)) revert UnknownEscrow(escrowId);
        return e;
    }
}
