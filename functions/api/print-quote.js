import { corsPreflight, json, withCors } from "./_lib/resp.js";
import { sendPrintInquiry } from "./_lib/email.js";
import { verifyTurnstile } from "./_lib/turnstile.js";
import { checkFiles, hasModelHeader, maxModelBytes } from "../../assets/print-models.js";

const origins = new Set(["https://www.innovatio-brutalis.se", "https://innovatio-brutalis.se"]);
const cors = { allowHeaders: "content-type, x-print-check", allowMethods: "POST,OPTIONS" };
const isOriginAllowed = request => origins.has(request.headers.get("Origin"));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const maxRequest = maxModelBytes + 65536;

export const onRequestOptions = context => isOriginAllowed(context.request)
  ? corsPreflight(context, cors)
  : new Response(null, { status: 403 });

// Only locally supplied content is sent to Resend, never a URL or visitor-specified recipient.
async function attachment(file, index) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let content = "";
  if (bytes.toBase64) content = bytes.toBase64();
  else {
    // Multiples of three keep padding confined to the last block.
    const chunk = 3 * 8192;
    for (let i=0; i<bytes.length; i+=chunk) {
      content += btoa(String.fromCharCode(...bytes.subarray(i,i+chunk)));
    }
  }
  const last = file.name.lastIndexOf(".");
  const base = file.name.slice(0,last).normalize("NFC").replace(/[^\p{L}\p{N} _()+.-]/gu,"_").slice(0,128);
  const filename = (index+1) + "-" + base + file.name.slice(last).toLowerCase();
  return { filename, content };
}

export const onRequestPost = async ({ request, env }) => {
  if (!isOriginAllowed(request)) return json({ ok: false }, { status: 403 });
  const reply = (status) => withCors(json({ ok: status === 200 }, { status }), { request, env, ...cors });
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get("Content-Type") || "")) return reply(415);
  if (!request.body || Number(request.headers.get("Content-Length")) > maxRequest) return reply(413);
  const token = request.headers.get("x-print-check");
  if (!token || token.length > 2048) return reply(403);
  try {
    const valid = await verifyTurnstile({
      env, token, remoteip: request.headers.get("CF-Connecting-IP"),
      expectedAction: "print_quote", expectedHostname: new URL(request.headers.get("Origin")).hostname,
    });
    if (!valid) return reply(403);
  } catch {
    return reply(504);
  }

  let form;
  try {
    // Bound the bytes read even when the browser omits Content-Length.
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxRequest) {
        await reader.cancel();
        return reply(413);
      }
      chunks.push(value);
    }
    const parts = new Blob(chunks, { type: "application/octet-stream" });
    form = await new Response(parts, { headers: { "content-type": request.headers.get("content-type") } }).formData();
  } catch {
    return reply(400);
  }
  const field = key => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const kind = field("kind"), cad = kind === "cad";
  const email = field("email"), message = field("message"), quantity = field("quantity");
  const page = field("page"), requestId = field("requestId");
  const models = form.getAll("model");
  if ((!cad && kind !== "print") || email.length > 254 || !/^[^\s@,;<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
      !message || message.length > 4800 || message.replace(/\r\n/g,"\n").length > 2400 ||
      !/^\/(?:en\/)?print\/(?:[a-z0-9-]+\/)?$/.test(page) || page.length > 120 || !uuid.test(requestId) ||
      (cad ? quantity || models.length : !quantity || quantity.length > 250 || /[\r\n]/.test(quantity))) return reply(400);

  const attachments = [];
  if (!cad) {
    const problem = checkFiles(models);
    if (problem) return reply(problem === "limit" ? 413 : 422);
    try {
      for (const file of models) {
        if (!await hasModelHeader(file)) return reply(422);
        attachments.push(await attachment(file, attachments.length));
      }
    } catch {
      return reply(422);
    }
  }
  try {
    const text = [
      cad ? "Hjälp med 3D-modell inför 3D-print" : "Offertförfrågan för 3D-print", "",
      "E-post  " + email,
      ...(cad ? [] : ["Antal  " + quantity, "3D-modeller  " + attachments.map(a=>a.filename).join(", ")]),
      "Från sida  https://www.innovatio-brutalis.se" + page, "", message,
    ].join("\n");
    const ok = await sendPrintInquiry({ env, replyTo: email, text, requestId, cad, attachments });
    return reply(ok ? 200 : 503);
  } catch {
    // Do not echo provider errors or enquiry data to the client or logs.
    return reply(502);
  }
};
