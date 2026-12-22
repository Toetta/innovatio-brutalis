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
      reject(new Error("Verification unavailable"));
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

async function verify(container, language) {
  const turnstile = await loadTurnstile();
  if (!container.isConnected) throw new Error("Page changed");
  let widget, timer;
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => { reject(new Error("Verification failed")); return true; };
      timer = setTimeout(fail, 90000);
      widget = turnstile.render(container, {
        sitekey: siteKey, action: "print_quote", language, theme: "dark",
        size: "flexible", appearance: "interaction-only", retry: "never",
        callback: resolve, "error-callback": fail, "expired-callback": fail, "timeout-callback": fail,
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
    busy(true);
    status.classList.remove("quote-error");
    status.textContent = t("Kontrollerar spamskyddet…", "Checking spam protection…");
    submit.textContent = t("Skickar…", "Sending…");
    try {
      requestId ||= crypto.randomUUID();
      const page = window.location.pathname;
      const token = await verify(find("[data-verification]"), box.dataset.language);
      if (!token || !box.isConnected) throw new Error("Verification incomplete");
      status.textContent = t("Skickar förfrågan…", "Sending your request…");
      const response = await fetch(endpoint, {
        method: "POST", credentials: "omit", cache: "no-store",
        headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ email: email.value.trim(), message: message.value.trim(), quantities: amounts, page, requestId, token }),
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("Unconfirmed submission");
      sent = true;
      form.setAttribute("aria-busy", "false");
      submit.textContent = t("Förfrågan skickad", "Request sent");
      status.textContent = t("Tack! Vi återkommer till din e-postadress.", "Thank you. We’ll reply by email.");
      status.focus();
      track("quote_request", { service: "print", category: "print" });
    } catch {
      if (sent || !box.isConnected) return;
      busy(false);
      submit.textContent = submitText;
      find("details").open = true;
      error(status, t("Vi kunde inte bekräfta att förfrågan skickades. Försök igen eller kopiera texten och mejla oss direkt.", "We couldn’t confirm your request. Try again or copy your draft and email us directly."));
    }
  });
  update();
  box.dataset.ready = "true";
  for (const element of box.querySelectorAll("[data-quote-controls]")) element.hidden = false;
  if (location.hash === "#" + box.id) requestAnimationFrame(() => box.scrollIntoView({ block: "start" }));
}
