import { parseAbi, type Address } from "viem";

/** tUSD8 on Aevum testnet: a USDC-style token (FiatTokenV2) with 6 decimals, EIP-2612 and EIP-3009. */
export const TUSD8_ADDRESS: Address = "0x456569838f1d43009A91ebA4263147Afd7233483";
export const TUSD8_DECIMALS = 6;

/** EIP-712 domain of tUSD8. MockUSD8 (local) uses the same name and version. */
export function tusd8Domain(chainId: number, verifyingContract: Address) {
  return { name: "tUSD8", version: "2", chainId, verifyingContract } as const;
}

export const erc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export const eip3009Abi = parseAbi([
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
]);

/** ABI of contracts/src/Checkout.sol. */
export const checkoutAbi = parseAbi([
  "function token() view returns (address)",
  "function merchant() view returns (address)",
  "function pay(bytes32 orderId, uint256 amount)",
  "function payWithAuthorization(bytes32 orderId, address from, uint256 amount, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationNonce(bytes32 orderId) view returns (bytes32)",
  "function isPaid(bytes32 orderId) view returns (bool)",
  "function paymentOf(bytes32 orderId) view returns ((address payer, uint64 paidAt, uint256 amount))",
  "event Paid(bytes32 indexed orderId, address indexed payer, uint256 amount)",
  "error AlreadyPaid(bytes32 orderId)",
  "error ZeroAmount()",
  "error ZeroAddress()",
]);

/** ABI of contracts/src/Escrow.sol. */
export const escrowAbi = parseAbi([
  "function token() view returns (address)",
  "function createEscrow(bytes32 escrowId, address freelancer, uint256 amount, uint64 deadline, string description)",
  "function fund(bytes32 escrowId)",
  "function fundWithAuthorization(bytes32 escrowId, address from, uint256 amount, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function approveAndRelease(bytes32 escrowId)",
  "function cancel(bytes32 escrowId)",
  "function claimRefund(bytes32 escrowId)",
  "function cancelUnfunded(bytes32 escrowId)",
  "function authorizationNonce(bytes32 escrowId) view returns (bytes32)",
  "function escrowOf(bytes32 escrowId) view returns ((address client, address freelancer, uint256 amount, uint64 deadline, uint64 createdAt, uint8 state, string description))",
  "event EscrowCreated(bytes32 indexed escrowId, address indexed client, address indexed freelancer, uint256 amount, uint64 deadline)",
  "event Funded(bytes32 indexed escrowId, address indexed client, uint256 amount)",
  "event Released(bytes32 indexed escrowId, address indexed freelancer, uint256 amount)",
  "event Refunded(bytes32 indexed escrowId, address indexed client, uint256 amount)",
  "event EscrowCancelled(bytes32 indexed escrowId)",
  "error ZeroAmount()",
  "error ZeroAddress()",
  "error EscrowExists(bytes32 escrowId)",
  "error UnknownEscrow(bytes32 escrowId)",
  "error NotClient()",
  "error WrongState(bytes32 escrowId, uint8 state)",
  "error DeadlineNotPassed(bytes32 escrowId, uint64 deadline)",
  "error AmountMismatch(bytes32 escrowId, uint256 expected, uint256 actual)",
  "error FreelancerIsClient()",
  "error InvalidDeadline()",
]);
