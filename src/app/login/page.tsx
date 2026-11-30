import { LOGIN_CUSTOMERS } from "@/lib/db/seed";

export default function LoginPage() {
  return (
    <main className="demo-ui mx-auto my-8 max-w-xl px-4 text-slate-900">
      <div className="rounded-xl border border-slate-300 bg-white p-5 sm:p-8">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          Sign in as a synthetic customer
        </h1>
        <p className="mt-2 text-slate-700">
          There are no passwords. All data is synthetic.
        </p>
        <form method="post" action="/api/login" className="mt-6 grid gap-3">
          {LOGIN_CUSTOMERS.map(({ key }) => (
            <button
              key={key}
              type="submit"
              name="customer"
              value={key}
              className="min-h-11 cursor-pointer rounded-md border border-slate-500 bg-slate-50 px-4 py-2 text-left font-medium hover:bg-slate-100"
            >
              {key === "ada"
                ? "Ada Okafor, Tern Analytics"
                : "Bram Lindqvist, Osprey Foods"}
            </button>
          ))}
        </form>
      </div>
    </main>
  );
}
