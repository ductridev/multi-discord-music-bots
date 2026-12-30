import { cookies } from "next/headers";

/** Drops the httpOnly login cookie when the bot API is down and cannot do it. */
export async function DELETE() {
  (await cookies()).delete("dashboard_session");
  return new Response(null, { status: 204 });
}
