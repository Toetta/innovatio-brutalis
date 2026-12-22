import { corsPreflight, json, withCors } from "./_lib/resp.js";
import { sendPrintInquiry } from "./_lib/email.js";
import { verifyTurnstile } from "./_lib/turnstile.js";

const origins = new Set(["https://www.innovatio-brutalis.se", "https://innovatio-brutalis.se"]);
const cors = { allowHeaders: "content-type", allowMethods: "POST,OPTIONS" };
const isOriginAllowed = request => origins.has(request.headers.get("Origin"));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export const onRequestOptions = context => isOriginAllowed(context.request)
  ? corsPreflight(context, cors)
  : new Response(null, { status: 403 });

export const onRequestPost = async ({ request, env }) => {
  if (!isOriginAllowed(request)) return json({ ok: false }, { status: 403 });
  const reply = (status) => withCors(json({ ok: status === 200 }, { status }), { request, env, ...cors });
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return reply(415);
  if (Number(request.headers.get("Content-Length")) > 16384) return reply(413);
  let data;
  try {
    const raw = await request.text();
    if (raw.length > 16384) return reply(413);
    data = JSON.parse(raw);
  } catch {
    return reply(400);
  }
  const { email, message, quantities, page, token, requestId } = data || {};
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@,;<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
      typeof message !== "string" || !message.trim() || message.length > 2400 ||
      !Array.isArray(quantities) || quantities.length < 1 || quantities.length > 4 ||
      !quantities.every(n => Number.isSafeInteger(n) && n > 0) ||
      typeof page !== "string" || page.length > 120 || !/^\/(?:en\/)?print\/(?:[a-z0-9-]+\/)?$/.test(page) ||
      typeof requestId !== "string" || !uuid.test(requestId) ||
      typeof token !== "string" || !token || token.length > 2048) return reply(400);
  try {
    const valid = await verifyTurnstile({
      env, token, remoteip: request.headers.get("CF-Connecting-IP"),
      expectedAction: "print_quote", expectedHostname: new URL(request.headers.get("Origin")).hostname,
    });
    if (!valid) return reply(403);
  } catch {
    return reply(504);
  }
  try {
    const text = [
      "Offertförfrågan för 3D-print", "",
      "E-post  " + email,
      "Antal att offerera (st)  " + [...new Set(quantities)].sort((a,b) => a-b).join(", "),
      "Från sida  https://www.innovatio-brutalis.se" + page, "", message.trim(),
    ].join("\n");
    const ok = await sendPrintInquiry({ env, replyTo: email, text, requestId });
    return reply(ok ? 200 : 503);
  } catch {
    // Do not echo provider errors or enquiry data to the client or logs.
    return reply(502);
  }
};
