// Dependency-free detector for hosted / remote runtimes. Shared by the harness gate and the
// session-secret check so the two lists cannot drift apart. Fails closed: any marker present
// means "hosted".
//
// NETLIFY (also set by `netlify dev`: fine, that path never needs the harness), DEPLOY_URL,
// DEPLOY_PRIME_URL, SITE_ID, SITE_NAME and URL (read-only Netlify function runtime variables),
// VERCEL, AWS Lambda markers (Netlify functions run on Lambda), and a remote DATABASE_URL.
export const HOSTED_RUNTIME_ENV = [
  "NETLIFY",
  "NETLIFY_DEV",
  "DEPLOY_URL",
  "DEPLOY_PRIME_URL",
  "SITE_ID",
  "SITE_NAME",
  "URL",
  "VERCEL",
  "VERCEL_ENV",
  "AWS_LAMBDA_FUNCTION_NAME",
  "AWS_EXECUTION_ENV",
  "LAMBDA_TASK_ROOT",
  "DATABASE_URL",
] as const;

export function hostedRuntime(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return HOSTED_RUNTIME_ENV.some((name) => Boolean(env[name]));
}
