import { getEnv } from "./env.js";

export const verifyTurnstile = async ({ env, token, remoteip, expectedAction, expectedHostname }) => {
  const { TURNSTILE_SECRET } = getEnv(env);
  if (!TURNSTILE_SECRET) {
    // Fail closed in prod; allow bypass in DEV_MODE only.
    const dev = String(env?.DEV_MODE || "").toLowerCase() === "true";
    return dev && !expectedAction && !expectedHostname;
  }
  if (!token) return false;

  const body = new URLSearchParams();
  body.set("secret", TURNSTILE_SECRET);
  body.set("response", token);
  if (remoteip) body.set("remoteip", remoteip);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10000),
  });

  const data = await res.json().catch(() => null);
  if (!data?.success) return false;
  if (expectedAction && data.action !== expectedAction) return false;
  if (expectedHostname && data.hostname !== expectedHostname) return false;
  return true;
};
