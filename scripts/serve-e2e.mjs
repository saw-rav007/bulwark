import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const next = "node_modules/next/dist/bin/next";
const env = { ...process.env, BULWARK_DB: "memory", NODE_ENV: "production" };
delete env.BULWARK_HARNESS;
delete env.BULWARK_HARNESS_TOKEN;

if (process.env.E2E_SKIP_BUILD !== "1") {
  const build = spawnSync(process.execPath, [next, "build"], {
    cwd,
    env,
    stdio: "inherit",
  });
  if (build.error || build.status !== 0) {
    console.error(
      `[serve-e2e] next build failed: ${build.error?.message ?? build.signal ?? build.status}`,
    );
    process.exit(build.status ?? 1);
  }
}

const server = spawn(
  process.execPath,
  [next, "start", "-p", "3101", "--hostname", "localhost"],
  {
    cwd,
    env,
    stdio: "inherit",
  },
);
const forwardInt = () => server.kill("SIGINT");
const forwardTerm = () => server.kill("SIGTERM");
process.on("SIGINT", forwardInt);
process.on("SIGTERM", forwardTerm);

server.on("error", (error) => {
  console.error(`[serve-e2e] next start failed: ${error.message}`);
  process.exitCode = 1;
});
server.on("close", (code, signal) => {
  process.off("SIGINT", forwardInt);
  process.off("SIGTERM", forwardTerm);
  process.exitCode =
    code ?? (signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : 1);
});
