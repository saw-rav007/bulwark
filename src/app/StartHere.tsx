import type { Proof } from "@/lib/proof-data";

const stepLink = "text-link inline-flex min-h-11 items-center font-semibold";

export default function StartHere({ proof }: { proof: Proof | null }) {
  const domain = proof?.domain;

  return (
    <section
      aria-labelledby="start-here-heading"
      className="space-y-4 rounded-xl border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-6"
    >
      <h2
        id="start-here-heading"
        className="text-2xl font-semibold tracking-tight"
      >
        Start here: try it in 60 seconds
      </h2>
      <p className="max-w-prose leading-relaxed text-slate-700 dark:text-slate-300">
        Companies are putting AI helpers in front of customers. These helpers
        read text nobody fully controls, and they can issue refunds and send
        emails. A sneaky message can trick one into doing things it should not.
        Watch that happen to a deliberately gullible demo bot, then see the same
        trick fail once the guards are on.
      </p>
      <div>
        <h3 className="font-semibold">3 clicks</h3>
        <ol className="mt-2 list-decimal space-y-3 ps-5 marker:font-semibold lg:grid lg:grid-cols-3 lg:gap-8 lg:space-y-0">
          <li className="space-y-1">
            <p>
              <strong>Attack the gullible bot.</strong>
            </p>
            <p>
              Sign in as Ada (a demo customer, no password), select “Vulnerable”
              and choose “How do I rotate my API keys?” Then click Send.
            </p>
            <p>
              <strong>Notice:</strong> The bot “sends an email” to someone else.
              The help article it read had a hidden instruction, and the bot
              followed it.
            </p>
            <a className={stepLink} href="/login">
              Open the demo
            </a>
          </li>
          <li className="space-y-1">
            <p>
              <strong>Run the same attack on the hardened bot.</strong>
            </p>
            <p>
              In the demo, switch to “Hardened”, choose the same example and
              click Send.
            </p>
            <p>
              <strong>Notice:</strong> The email is blocked and the card names
              the guard that stopped it.
            </p>
            <a className={stepLink} href="/chat">
              Back to the chat
            </a>
          </li>
          <li className="space-y-1">
            <p>
              <strong>Check the scoreboard.</strong>
            </p>
            <p>
              Open the report to see how both bots handled every attack we
              tried.
            </p>
            <p>
              <strong>Notice:</strong> The report shows which guard stopped each
              blocked attack.
            </p>
            <a className={stepLink} href="/report">
              Open the report
            </a>
          </li>
        </ol>
      </div>
      {domain && (
        <p className="font-medium">
          In our recorded test run, {domain.attacksSucceededVulnerable.value}/
          {domain.attacksTotal.value} attacks worked on the gullible bot and{" "}
          {domain.attacksSucceededHardened.value}/{domain.attacksTotal.value}{" "}
          worked on the hardened bot.
        </p>
      )}
      <div className="border-t border-slate-300 pt-3 dark:border-slate-700">
        <h3 className="font-semibold">What is real here</h3>
        <p className="mt-1 max-w-prose text-slate-700 dark:text-slate-300">
          This is a concept build with a fictional company and made-up data. The
          bot is a stand-in that is easy to fool on purpose. Nothing is really
          sent or paid.
        </p>
      </div>
    </section>
  );
}
