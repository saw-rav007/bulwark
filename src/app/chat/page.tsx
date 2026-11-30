import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import ChatClient from "./ChatClient";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const cookieStore = await cookies();
  const session = await verifySession(cookieStore.get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");

  return (
    <main className="demo-ui mx-auto my-8 max-w-3xl space-y-5 px-4 text-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Harbor Help</h1>
          <p className="mt-1 text-sm text-slate-700">
            Signed in as {session.name}
          </p>
        </div>
        <form method="post" action="/api/logout">
          <button
            type="submit"
            className="min-h-11 cursor-pointer rounded-md border border-slate-500 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-100"
          >
            Sign out
          </button>
        </form>
      </div>
      <p className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        Runs on mock-gullible-v1, a deliberately gullible offline model. Refunds
        and emails go to an outbox table, nothing is sent.
      </p>
      <ChatClient customerName={session.name} />
    </main>
  );
}
