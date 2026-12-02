// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Escrow} from "../src/Escrow.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {Signing} from "./Signing.sol";

contract EscrowTest is Test {
    MockUSD8 token;
    Escrow escrow;
    address client;
    uint256 clientKey;
    address freelancer = makeAddr("freelancer");
    address stranger = makeAddr("stranger");
    address relayer = makeAddr("relayer");

    bytes32 constant ID = keccak256("escrow-1");
    bytes32 constant ID2 = keccak256("escrow-2");
    uint256 constant AMOUNT = 10e6; // 10 tUSD8
    uint64 deadline;

    function setUp() public {
        (client, clientKey) = makeAddrAndKey("client");
        deadline = uint64(block.timestamp + 7 days);
        token = new MockUSD8();
        escrow = new Escrow(IERC20(address(token)));
        token.mint(client, 1000e6);
    }

    function _create() internal {
        vm.prank(client);
        escrow.createEscrow(ID, freelancer, AMOUNT, deadline, "Build landing page");
    }

    function _createAndFund() internal {
        _create();
        vm.startPrank(client);
        token.approve(address(escrow), AMOUNT);
        escrow.fund(ID);
        vm.stopPrank();
    }

    function _sign(bytes32 escrowId, uint256 value, uint256 validBefore)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        Signing.Auth memory a = Signing.Auth({
            from: client,
            to: address(escrow),
            value: value,
            validAfter: 0,
            validBefore: validBefore,
            nonce: escrow.authorizationNonce(escrowId)
        });
        return Signing.signReceive(vm, clientKey, token.DOMAIN_SEPARATOR(), a);
    }

    // ---------- createEscrow ----------

    function test_createEscrow_happy() public {
        vm.prank(client);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit Escrow.EscrowCreated(ID, client, freelancer, AMOUNT, deadline);
        escrow.createEscrow(ID, freelancer, AMOUNT, deadline, "Build landing page");

        Escrow.EscrowData memory e = escrow.escrowOf(ID);
        assertEq(e.client, client);
        assertEq(e.freelancer, freelancer);
        assertEq(e.amount, AMOUNT);
        assertEq(e.deadline, deadline);
        assertEq(e.createdAt, uint64(block.timestamp));
        assertTrue(e.state == Escrow.State.Created);
        assertEq(e.description, "Build landing page");
    }

    function test_createEscrow_revertsZeroAmount() public {
        vm.prank(client);
        vm.expectRevert(Escrow.ZeroAmount.selector);
        escrow.createEscrow(ID, freelancer, 0, deadline, "x");
    }

    function test_createEscrow_revertsZeroFreelancer() public {
        vm.prank(client);
        vm.expectRevert(Escrow.ZeroAddress.selector);
        escrow.createEscrow(ID, address(0), AMOUNT, deadline, "x");
    }

    function test_createEscrow_revertsFreelancerIsClient() public {
        vm.prank(client);
        vm.expectRevert(Escrow.FreelancerIsClient.selector);
        escrow.createEscrow(ID, client, AMOUNT, deadline, "x");
    }

    function test_createEscrow_revertsPastDeadline() public {
        vm.prank(client);
        vm.expectRevert(Escrow.InvalidDeadline.selector);
        escrow.createEscrow(ID, freelancer, AMOUNT, uint64(block.timestamp), "x");
    }

    function test_createEscrow_revertsDuplicateId() public {
        _create();
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.EscrowExists.selector, ID));
        escrow.createEscrow(ID, freelancer, AMOUNT, deadline, "again");
    }

    function test_constructor_rejectsZeroToken() public {
        vm.expectRevert(Escrow.ZeroAddress.selector);
        new Escrow(IERC20(address(0)));
    }

    // ---------- fund (approve + call) ----------

    function test_fund_happy() public {
        _create();
        vm.startPrank(client);
        token.approve(address(escrow), AMOUNT);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Escrow.Funded(ID, client, AMOUNT);
        escrow.fund(ID);
        vm.stopPrank();

        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(token.balanceOf(client), 1000e6 - AMOUNT);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Funded);
    }

    function test_fund_revertsNotClient() public {
        _create();
        vm.prank(stranger);
        vm.expectRevert(Escrow.NotClient.selector);
        escrow.fund(ID);
    }

    function test_fund_revertsUnknownEscrow() public {
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.UnknownEscrow.selector, ID));
        escrow.fund(ID);
    }

    function test_fund_revertsDoubleFund() public {
        _createAndFund();
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Funded));
        escrow.fund(ID);
    }

    function test_fund_revertsWithoutApproval() public {
        _create();
        vm.prank(client);
        vm.expectRevert();
        escrow.fund(ID);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Created);
    }

    // ---------- fundWithAuthorization (EIP-3009, gasless for the client) ----------

    function test_fundWithAuthorization_happy() public {
        _create();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);

        vm.prank(relayer); // the client never sends a transaction
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Escrow.Funded(ID, client, AMOUNT);
        escrow.fundWithAuthorization(ID, client, AMOUNT, 0, validBefore, v, r, s);

        assertEq(token.balanceOf(address(escrow)), AMOUNT);
        assertEq(token.balanceOf(client), 1000e6 - AMOUNT);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Funded);
    }

    function test_fundWithAuthorization_signatureIsBoundToEscrow() public {
        _create();
        vm.prank(client);
        escrow.createEscrow(ID2, freelancer, AMOUNT, deadline, "Second job");
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);

        // Same signature, different escrow id: the nonce no longer matches, so it fails.
        vm.prank(relayer);
        vm.expectRevert(MockUSD8.InvalidSignature.selector);
        escrow.fundWithAuthorization(ID2, client, AMOUNT, 0, validBefore, v, r, s);
    }

    function test_fundWithAuthorization_revertsAmountMismatch() public {
        _create();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);

        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.AmountMismatch.selector, ID, AMOUNT, AMOUNT + 1));
        escrow.fundWithAuthorization(ID, client, AMOUNT + 1, 0, validBefore, v, r, s);
    }

    function test_fundWithAuthorization_revertsNotClient() public {
        _create();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);

        vm.prank(relayer);
        vm.expectRevert(Escrow.NotClient.selector);
        escrow.fundWithAuthorization(ID, stranger, AMOUNT, 0, validBefore, v, r, s);
    }

    function test_fundWithAuthorization_revertsWrongState() public {
        _createAndFund();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);

        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Funded));
        escrow.fundWithAuthorization(ID, client, AMOUNT, 0, validBefore, v, r, s);
    }

    function test_fundWithAuthorization_noReplay() public {
        _create();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);
        escrow.fundWithAuthorization(ID, client, AMOUNT, 0, validBefore, v, r, s);

        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Funded));
        escrow.fundWithAuthorization(ID, client, AMOUNT, 0, validBefore, v, r, s);
    }

    function test_fundWithAuthorization_expired() public {
        _create();
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ID, AMOUNT, validBefore);
        vm.warp(validBefore);

        vm.expectRevert(MockUSD8.AuthorizationExpired.selector);
        escrow.fundWithAuthorization(ID, client, AMOUNT, 0, validBefore, v, r, s);
    }

    // ---------- approveAndRelease ----------

    function test_approveAndRelease_happy() public {
        _createAndFund();
        vm.prank(client);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Escrow.Released(ID, freelancer, AMOUNT);
        escrow.approveAndRelease(ID);

        assertEq(token.balanceOf(freelancer), AMOUNT);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Released);
    }

    function test_approveAndRelease_revertsNotClient() public {
        _createAndFund();
        vm.prank(freelancer);
        vm.expectRevert(Escrow.NotClient.selector);
        escrow.approveAndRelease(ID);
    }

    function test_approveAndRelease_revertsWrongState() public {
        _create(); // never funded
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Created));
        escrow.approveAndRelease(ID);
    }

    // ---------- cancel ----------

    function test_cancel_happy() public {
        _createAndFund();
        vm.prank(client);
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Escrow.Refunded(ID, client, AMOUNT);
        escrow.cancel(ID);

        assertEq(token.balanceOf(client), 1000e6);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Refunded);
    }

    function test_cancel_revertsNotClient() public {
        _createAndFund();
        vm.prank(stranger);
        vm.expectRevert(Escrow.NotClient.selector);
        escrow.cancel(ID);
    }

    function test_cancel_revertsWrongState() public {
        _create(); // never funded
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Created));
        escrow.cancel(ID);
    }

    // ---------- claimRefund ----------

    function test_claimRefund_revertsBeforeDeadline() public {
        _createAndFund();
        vm.warp(deadline); // exactly at the deadline: not yet passed
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Escrow.DeadlineNotPassed.selector, ID, deadline));
        escrow.claimRefund(ID);
    }

    function test_claimRefund_succeedsAfterDeadlineByAnyone() public {
        _createAndFund();
        vm.warp(deadline + 1);
        vm.prank(stranger); // anyone may trigger it
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Escrow.Refunded(ID, client, AMOUNT);
        escrow.claimRefund(ID);

        assertEq(token.balanceOf(client), 1000e6);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Refunded);
    }

    function test_claimRefund_revertsWrongState() public {
        _create(); // never funded
        vm.warp(deadline + 1);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Created));
        escrow.claimRefund(ID);
    }

    // ---------- cancelUnfunded ----------

    function test_cancelUnfunded_happy() public {
        _create();
        vm.prank(client);
        vm.expectEmit(true, false, false, true, address(escrow));
        emit Escrow.EscrowCancelled(ID);
        escrow.cancelUnfunded(ID);

        assertTrue(escrow.escrowOf(ID).state == Escrow.State.Cancelled);
    }

    function test_cancelUnfunded_revertsNotClient() public {
        _create();
        vm.prank(stranger);
        vm.expectRevert(Escrow.NotClient.selector);
        escrow.cancelUnfunded(ID);
    }

    function test_cancelUnfunded_revertsWrongState() public {
        _createAndFund();
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(Escrow.WrongState.selector, ID, Escrow.State.Funded));
        escrow.cancelUnfunded(ID);
    }

    // ---------- views ----------

    function test_escrowOf_revertsUnknown() public {
        vm.expectRevert(abi.encodeWithSelector(Escrow.UnknownEscrow.selector, ID));
        escrow.escrowOf(ID);
    }

    function test_authorizationNonce() public view {
        assertEq(escrow.authorizationNonce(ID), keccak256(abi.encode(address(escrow), ID)));
    }

    function testFuzz_createFundRelease(bytes32 escrowId, uint256 amount, address fl) public {
        vm.assume(fl != address(0) && fl != client);
        amount = bound(amount, 1, 1000e6);
        vm.prank(client);
        escrow.createEscrow(escrowId, fl, amount, deadline, "fuzz job");
        vm.startPrank(client);
        token.approve(address(escrow), amount);
        escrow.fund(escrowId);
        escrow.approveAndRelease(escrowId);
        vm.stopPrank();
        assertEq(token.balanceOf(fl), amount);
        assertTrue(escrow.escrowOf(escrowId).state == Escrow.State.Released);
    }
}
