// Load the bot check only when someone actually submits a complete enquiry.
const endpoint = "https://innovatio-brutalis.pages.dev/api/print-quote";
const siteKey = "0x4AAAAAAChDtETbf_hp3tmL";
let loading;

function loadTurnstile() {
  if (window.turnstile?.render) return Promise.resolve(window.turnstile);
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error("unavailable"));
    };
    const timer = setTimeout(fail, 10000);
    script.async = true;
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onerror = fail;
    script.onload = () => {
      if (!window.turnstile?.render) return fail();
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    document.head.appendChild(script);
  });
  return loading;
}

async function verify(container, language, onInteraction) {
  const turnstile = await loadTurnstile();
  if (!container.isConnected) throw new Error("Page changed");
  let widget, timer;
  try {
    return await new Promise((resolve, reject) => {
      const expired = () => reject(new Error("expired"));
      const fail = code => {
        const value = String(code);
        if (value === "110600" || value === "110620") expired();
        else reject(new Error(/^\d{6}$/.test(value) ? value : "failed"));
        return true;
      };
      timer = setTimeout(expired, 180000);
      widget = turnstile.render(container, {
        sitekey: siteKey, action: "print_quote", language, theme: "dark",
        size: container.parentElement.clientWidth < 300 ? "compact" : "flexible",
        appearance: "interaction-only", retry: "never",
        "before-interactive-callback": onInteraction,
        callback: resolve, "error-callback": fail, "expired-callback": expired, "timeout-callback": expired,
      });
    });
  } finally {
    clearTimeout(timer);
    if (widget != null) turnstile.remove(widget);
  }
}

export function initPrintQuote(box, track) {
  if (!box.isConnected || box.dataset.ready) return;
  const find = (selector) => box.querySelector(selector);
  const t = (sv, en) => box.dataset.language === "en" ? en : sv;
  const form = find("form");
  const quantities = find("fieldset");
  const other = find("input[type=number]");
  const email = find("input[type=email]");
  const message = find("[data-message]");
  const submit = find("button[type=submit]");
  const status = find(".quote-feedback");
  const verification = find("[data-verification]");
  const count = find("output");
  const draft = find("[data-draft]");
  const mail = find("[data-mail]");
  const copyStatus = find("[data-copy-status]");
  const link = mail.getAttribute("href");
  const submitText = submit.textContent;
  let requestId, sent = false;

  function selection() {
    const list = Array.from(quantities.querySelectorAll("input:checked"), node => Number(node.value));
    if (other.validity.valid && Number.isSafeInteger(other.valueAsNumber)) list.push(other.valueAsNumber);
    return [...new Set(list)].sort((a,b) => a-b);
  }
  function update() {
    const numbers = selection();
    const text = numbers.length ? numbers.join(", ") + t(" st", " pcs") : "";
    const bad = !other.validity.valid || (other.value && !Number.isSafeInteger(other.valueAsNumber));
    count.classList.toggle("quote-error", Boolean(bad));
    count.textContent = bad ? t("Ange ett heltal från 1.", "Enter a whole number of 1 or more.") :
      text ? t("Valt för offert · ", "Selected for quote · ") + text : t("Inget antal valt", "No quantity selected");
    draft.value = [
      t("Hej! Jag vill gärna ha styckpris och leveranstid.", "Hello, could you quote unit prices and a lead time?"),
      t("Antal  ", "Quantities  ") + (text || "___"), "",
      message.value.trim() || t("Detalj, material, mått och leveransdatum  ", "Part, material, dimensions and delivery date  "),
    ].join("\n");
    mail.setAttribute("href", link + "&body=" + encodeURIComponent(draft.value.replace(/\n/g, "\r\n")));
    copyStatus.textContent = "";
  }

  box.addEventListener("input", () => {
    requestId = undefined;
    if (!sent) status.textContent = "";
    update();
  });
  find("[data-copy]").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(draft.value);
      copyStatus.textContent = t("Texten är kopierad.", "Text copied.");
    } catch {
      draft.focus();
      draft.select();
      copyStatus.textContent = t("Kopiera den markerade texten.", "Copy the selected text.");
    }
  });
  mail.addEventListener("click", () => {
    copyStatus.textContent = t("Öppnas inget mejlprogram? Kopiera texten och använd adressen ovan.", "No email app? Copy the text and use the address above.");
  });

  function error(node, text) {
    status.classList.add("quote-error");
    status.textContent = text;
    node.focus();
  }
  function verificationError(reason) {
    if (reason === "expired") return t("Tiden för spamskyddet gick ut.", "The spam check timed out.");
    if (reason === "unavailable") return t("Spamskyddet kunde inte laddas.", "The spam check could not load.");
    const code = /^\d{6}$/.test(reason) ? " (" + reason + ")" : "";
    return t("Spamskyddet kunde inte slutföra kontrollen", "The spam check could not be completed") + code + ".";
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled || sent) return;
    update();
    const amounts = selection();
    if (!other.validity.valid || (other.value && !Number.isSafeInteger(other.valueAsNumber))) {
      return error(other, t("Eget antal måste vara ett heltal från 1.", "Enter a positive whole number."));
    }
    if (!amounts.length) {
      count.textContent = t("Välj minst ett antal eller skriv ett eget.", "Choose a quantity or enter your own.");
      count.classList.add("quote-error");
      return error(find("input[type=checkbox]"), count.textContent);
    }
    if (!email.validity.valid || !/^[^\s@,;<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email.value.trim())) {
      return error(email, t("Ange en giltig e-postadress.", "Enter a valid email address."));
    }
    if (!message.value.trim()) return error(message, t("Beskriv kort vad du vill tillverka.", "Briefly describe the part."));
    const busy = (value) => {
      quantities.disabled = email.disabled = message.disabled = submit.disabled = value;
      form.setAttribute("aria-busy", String(value));
    };
    const failed = text => {
      if (!box.isConnected) return;
      busy(false);
      submit.textContent = submitText;
      find("details").open = true;
      error(status, text);
    };
    const notSent = t(" Inget skickades. Försök igen eller kopiera texten och mejla oss.", " Nothing was sent. Try again or copy your message and email us.");
    const unconfirmed = t("Vi kunde inte bekräfta att förfrågan skickades. Försök igen eller kopiera texten och mejla oss direkt.", "We couldn’t confirm your request. Try again or copy your draft and email us directly.");
    busy(true);
    status.classList.remove("quote-error");
    status.textContent = t("Kontrollerar spamskyddet…", "Checking spam protection…");
    submit.textContent = t("Kontrollerar…", "Checking…");
    let token;
    try {
      token = await verify(verification, box.dataset.language, () => {
        form.setAttribute("aria-busy", "false");
        status.textContent = t("Bekräfta i rutan ovan för att skicka förfrågan.", "Complete the check above to send your request.");
        requestAnimationFrame(() => verification.scrollIntoView({ block: "nearest" }));
      });
      if (!token) throw new Error("failed");
    } catch (reason) {
      return failed(verificationError(reason?.message) + notSent);
    }
    if (!box.isConnected) return;
    form.setAttribute("aria-busy", "true");
    submit.textContent = t("Skickar…", "Sending…");
    try {
      requestId ||= crypto.randomUUID();
      const page = window.location.pathname;
      status.textContent = t("Skickar förfrågan…", "Sending your request…");
      const response = await fetch(endpoint, {
        method: "POST", credentials: "omit", cache: "no-store",
        headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ email: email.value.trim(), message: message.value.trim(), quantities: amounts, page, requestId, token }),
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true) {
        if (result?.ok !== false) return failed(unconfirmed);
        if (response.status === 403 || response.status === 504) return failed(t("Servern kunde inte verifiera spamskyddet.", "The server could not verify the spam check.") + notSent);
        if (response.status === 503) return failed(t("Mejltjänsten är inte tillgänglig.", "The email service is unavailable.") + notSent);
        if (response.status === 502) return failed(t("Mejltjänsten kunde inte bekräfta leveransen. Kopiera gärna texten och mejla oss direkt.", "The email service could not confirm delivery. You can copy the text and email us directly."));
        if (response.status === 400 || response.status === 413) return failed(t("Kontrollera e-postadress, antal och meddelandets längd.", "Check your email address, quantities and message length.") + notSent);
        return failed(unconfirmed);
      }
      sent = true;
      form.setAttribute("aria-busy", "false");
      submit.textContent = t("Förfrågan skickad", "Request sent");
      status.textContent = t("Tack! Vi återkommer till din e-postadress.", "Thank you. We’ll reply by email.");
      status.focus();
      track("quote_request", { service: "print", category: "print" });
    } catch {
      if (!sent) failed(unconfirmed);
    }
  });
  update();
  box.dataset.ready = "true";
  for (const element of box.querySelectorAll("[data-quote-controls]")) element.hidden = false;
  if (location.hash === "#" + box.id) requestAnimationFrame(() => box.scrollIntoView({ block: "start" }));
}
