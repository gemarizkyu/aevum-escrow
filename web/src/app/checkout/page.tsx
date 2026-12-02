import { redirect } from "next/navigation";

/** The old checkout demo moved: escrows are created at /escrow/new now. */
export default function CheckoutRedirect() {
  redirect("/escrow/new");
}
