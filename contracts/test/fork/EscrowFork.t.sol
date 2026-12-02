// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Escrow} from "../../src/Escrow.sol";
import {Signing} from "../Signing.sol";

interface ITUSD8 is IERC20 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function authorizationState(address, bytes32) external view returns (bool);
    function configureMinter(address minter, uint256 mintingAllowance) external;
    function mint(address to, uint256 amount) external;
}

/// @notice Runs Escrow against the REAL tUSD8 on a local fork of Aevum testnet. No funds needed:
///         tUSD8 is minted by impersonating its master minter (fork only).
///         Run with: make test-fork   (or: forge test --match-path 'test/fork/*' --fork-url aevum --evm-version shanghai)
contract EscrowForkTest is Test {
    ITUSD8 constant TUSD8 = ITUSD8(0x456569838f1d43009A91ebA4263147Afd7233483);
    address constant TUSD8_MM = 0x4d4b7031D35B74215bebe33F6AF6e682Ea99d0b1;

    function _mintTusd8(address to, uint256 amount) internal {
        vm.startPrank(TUSD8_MM);
        TUSD8.configureMinter(TUSD8_MM, 1_000_000_000_000_000);
        TUSD8.mint(to, amount);
        vm.stopPrank();
    }

    function test_fork_createFundRelease() public {
        assertEq(block.chainid, 44005, "run with --fork-url aevum");
        address freelancer = makeAddr("freelancer");
        address client = makeAddr("client");
        Escrow escrow = new Escrow(TUSD8);
        _mintTusd8(client, 100e6);

        bytes32 escrowId = keccak256("fork-escrow-1");
        uint64 deadline = uint64(block.timestamp + 7 days);
        vm.prank(client);
        escrow.createEscrow(escrowId, freelancer, 5e6, deadline, "Fork job");

        vm.startPrank(client);
        TUSD8.approve(address(escrow), 5e6);
        escrow.fund(escrowId);
        escrow.approveAndRelease(escrowId);
        vm.stopPrank();

        assertEq(TUSD8.balanceOf(freelancer), 5e6);
        assertEq(TUSD8.balanceOf(address(escrow)), 0);
        assertEq(TUSD8.balanceOf(client), 95e6);
        assertTrue(escrow.escrowOf(escrowId).state == Escrow.State.Released);
    }

    function test_fork_createFundClaimRefund() public {
        address freelancer = makeAddr("freelancer");
        address client = makeAddr("client");
        address stranger = makeAddr("stranger");
        Escrow escrow = new Escrow(TUSD8);
        _mintTusd8(client, 100e6);

        bytes32 escrowId = keccak256("fork-escrow-2");
        uint64 deadline = uint64(block.timestamp + 7 days);
        vm.prank(client);
        escrow.createEscrow(escrowId, freelancer, 5e6, deadline, "Fork job 2");

        vm.startPrank(client);
        TUSD8.approve(address(escrow), 5e6);
        escrow.fund(escrowId);
        vm.stopPrank();

        vm.warp(deadline + 1);
        vm.prank(stranger);
        escrow.claimRefund(escrowId);

        assertEq(TUSD8.balanceOf(client), 100e6);
        assertEq(TUSD8.balanceOf(address(escrow)), 0);
        assertTrue(escrow.escrowOf(escrowId).state == Escrow.State.Refunded);
    }

    function test_fork_fundWithAuthorization() public {
        address freelancer = makeAddr("freelancer");
        (address client, uint256 clientKey) = makeAddrAndKey("client");
        Escrow escrow = new Escrow(TUSD8);
        _mintTusd8(client, 100e6);

        bytes32 escrowId = keccak256("fork-escrow-3");
        uint64 deadline = uint64(block.timestamp + 7 days);
        vm.prank(client);
        escrow.createEscrow(escrowId, freelancer, 5e6, deadline, "Fork job 3");

        uint256 validBefore = block.timestamp + 1 hours;
        Signing.Auth memory a = Signing.Auth({
            from: client,
            to: address(escrow),
            value: 5e6,
            validAfter: 0,
            validBefore: validBefore,
            nonce: escrow.authorizationNonce(escrowId)
        });
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(vm, clientKey, TUSD8.DOMAIN_SEPARATOR(), a);

        vm.prank(makeAddr("relayer"));
        escrow.fundWithAuthorization(escrowId, client, 5e6, 0, validBefore, v, r, s);

        assertEq(TUSD8.balanceOf(address(escrow)), 5e6);
        assertEq(TUSD8.balanceOf(client), 95e6);
        assertTrue(escrow.escrowOf(escrowId).state == Escrow.State.Funded);
        assertTrue(TUSD8.authorizationState(client, escrow.authorizationNonce(escrowId)));
    }
}
