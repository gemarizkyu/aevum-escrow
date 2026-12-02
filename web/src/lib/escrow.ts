import { keccak256, toHex, type Hex } from "viem";

/** Escrow states, in the order of `Escrow.State` in contracts/src/Escrow.sol. */
export const ESCROW_STATES = ["Created", "Funded", "Released", "Refunded", "Cancelled"] as const;

export type EscrowState = (typeof ESCROW_STATES)[number];

export function escrowStateLabel(state: number): EscrowState | "Unknown" {
  return ESCROW_STATES[state] ?? "Unknown";
}

export function newEscrowId(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return keccak256(toHex(bytes));
}

/** Short, human-friendly label for a bytes32 escrow id. */
export function escrowLabel(escrowId: Hex): string {
  return `#${escrowId.slice(2, 6).toUpperCase()}-${escrowId.slice(-4).toUpperCase()}`;
}

export function short(value: string, head = 6, tail = 4): string {
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
}

/** "2026-12-31 23:59" in the user's locale, from a unix timestamp (seconds). */
export function formatDeadline(deadline: bigint | number): string {
  return new Date(Number(deadline) * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Human countdown ("in 3 days", "2 hours ago") from a unix timestamp (seconds). */
export function deadlineIn(deadline: bigint | number, nowMs = Date.now()): string {
  const diff = Number(deadline) * 1000 - nowMs;
  const abs = Math.abs(diff);
  const unit =
    abs >= 86_400_000 ? `${Math.floor(abs / 86_400_000)} day${Math.floor(abs / 86_400_000) === 1 ? "" : "s"}` :
    abs >= 3_600_000 ? `${Math.floor(abs / 3_600_000)} hour${Math.floor(abs / 3_600_000) === 1 ? "" : "s"}` :
    abs >= 60_000 ? `${Math.floor(abs / 60_000)} min` :
    `${Math.floor(abs / 1000)} sec`;
  return diff >= 0 ? `in ${unit}` : `${unit} ago`;
}

/** Turn a `datetime-local` input value ("2026-12-31T23:59") into a unix timestamp (seconds). */
export function datetimeLocalToUnix(value: string): number {
  return Math.floor(new Date(value).getTime() / 1000);
}
