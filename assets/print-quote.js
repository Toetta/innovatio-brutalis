import { checkFiles, hasModelHeader } from "./print-models.js";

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
  const files = find("#quote-files");
  const upload = find("[data-upload]");
  const list = find("[data-files]");
  const fileMsg = find("#file-feedback");
  const quantity = find("#quote-quantity");
  const mode = find("[data-switch]");
  const email = find("input[type=email]");
  const message = find("[data-message]");
  const submit = find("button[type=submit]");
  const status = find(".quote-feedback");
  const verification = find("[data-verification]");
  const draft = find("[data-draft]");
  const mail = find("[data-mail]");
  const gmail = find("[data-gmail]");
  const copyStatus = find("[data-copy-status]");
  const recipient = mail.getAttribute("href").split("?")[0];
  const printText = submit.textContent;
  const switchText = mode.textContent;
  const printPlaceholder = message.placeholder;
  let requestId, sent = false, cad = false, models = [];

  function update() {
    requestId = undefined;
    if (!sent) status.textContent = "";
    const subject = cad ? t("Hjälp med 3D-modell", "3D modelling enquiry") : box.dataset.subject;
    const link = recipient + "?subject=" + encodeURIComponent(subject);
    draft.value = [
      ...(cad ? [t("Hej! Jag behöver hjälp med en 3D-modell.", "Hello, I need help creating a 3D model.")] : [
        t("Hej! Jag vill gärna ha styckpris och leveranstid.", "Hello, could you quote unit prices and a lead time?"),
        t("Antal  ", "Quantities  ") + (quantity.value.trim() || "___"),
      ]), "", message.value.trim(),
    ].join("\n");
    mail.setAttribute("href", link + "&body=" + encodeURIComponent(draft.value.replace(/\n/g, "\r\n")));
    gmail.href = "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(recipient.slice(7)) + "&su=" + encodeURIComponent(subject);
    copyStatus.textContent = "";
  }
  function fileError(key) {
    return ({
      missing: t("Bifoga minst en 3D-modell för att begära pris. Saknar du modell kan du välja CAD-hjälp.", "Attach a 3D model for pricing. If you have no model yet, choose CAD help."),
      limit: t("Välj högst fem filer på totalt 10 MB. För större modeller kan du mejla en delningslänk.", "Choose up to five files totalling 10 MB. Email a sharing link for larger models."),
      duplicate: t("Två filer har samma namn. Välj olika filnamn så att vi kan skilja dem åt.", "Two files have the same name. Please use distinct filenames."),
      format: t("Välj en 3D-modell i STEP, STP, STL eller 3MF. Kontrollera filen och välj den igen.", "Choose a STEP, STP, STL or 3MF model. Check the file and select it again."),
    })[key];
  }
  function showFiles(problem = "") {
    fileMsg.classList.toggle("quote-error", !!problem);
    files.setAttribute("aria-invalid", String(!!problem));
    fileMsg.textContent = problem ? fileError(problem) :
      models.length ? t("Valda filer", "Selected files") + " · " + models.length : "";
    list.hidden = !models.length;
    list.replaceChildren();
    models.forEach((file, i) => {
      const row = document.createElement("li"), remove = document.createElement("button");
      const size = file.size < 1000000 ? Math.ceil(file.size/1000) + " kB" : (file.size/1000000).toFixed(1) + " MB";
      row.append(file.name + " · " + size);
      remove.type = "button";
      remove.textContent = t("Ta bort", "Remove");
      remove.setAttribute("aria-label", remove.textContent + " " + file.name);
      remove.addEventListener("click", () => {
        models.splice(i,1);
        showFiles();
        update();
        files.focus();
      });
      row.append(remove);
      list.append(row);
    });
  }
  function addFiles(items) {
    if (!items.length || files.disabled) return;
    const incoming = Array.from(items);
    const next = [...models, ...incoming];
    const problem = checkFiles(next);
    if (!problem) models = next;
    showFiles(problem);
    if (problem && models.length) {
      fileMsg.textContent += t(" Bara filerna i listan kommer att skickas.", " Only the listed files will be sent.");
    }
    update();
    files.value = "";
  }
  files.addEventListener("change", () => addFiles(files.files));
  upload.addEventListener("dragover", e => {
    e.preventDefault();
    if (!files.disabled) upload.classList.add("dragging");
  });
  upload.addEventListener("dragleave", () => upload.classList.remove("dragging"));
  upload.addEventListener("drop", e => {
    e.preventDefault();
    upload.classList.remove("dragging");
    addFiles(e.dataTransfer.files);
  });
  mode.addEventListener("click", () => {
    cad = !cad;
    find("[data-print-only]").hidden = cad;
    find("[data-cad-only]").hidden = !cad;
    find("[data-attach-note]").hidden = cad;
    mode.textContent = cad ? t("Jag har en modell – begär offert på 3D-print", "I have a model – request a printing quote") : switchText;
    submit.textContent = cad ? t("Be om CAD-hjälp", "Ask for CAD help") : printText;
    message.placeholder = cad ? t("Beskriv delen och vad du har för underlag. En skiss, ett foto eller en befintlig detalj kan vara en start.", "Describe your part and what you have. A sketch, a photo or an existing part can be a starting point.") : printPlaceholder;
    update();
    box.scrollIntoView({ block: "start" });
  });
  for (const control of [quantity, message, email]) control.addEventListener("input", update);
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

  gmail.addEventListener("click", () => {
    copyStatus.textContent = cad ? t("Klistra in din text i Gmail.", "Paste your message in Gmail.") :
      t("Klistra in texten och bifoga modellen i Gmail.", "Paste the message and attach the model in Gmail.");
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
    if (!cad) {
      const problem = checkFiles(models);
      if (problem) {
        showFiles(problem);
        files.focus();
        return;
      }
      if (!quantity.value.trim()) return error(quantity, t("Ange önskat antal, gärna per modell.", "Enter a quantity for each model."));
    }
    if (!email.validity.valid || !/^[^\s@,;<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email.value.trim())) {
      return error(email, t("Ange en giltig e-postadress.", "Enter a valid email address."));
    }
    if (!message.value.trim()) return error(message, t("Beskriv kort vad du vill tillverka.", "Briefly describe the part."));
    const submitText = submit.textContent;
    const busy = (value) => {
      for (const el of [files, quantity, email, message, submit, mode, ...list.querySelectorAll("button")]) el.disabled = value;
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
    if (!cad) {
      status.textContent = t("Kontrollerar filerna…", "Checking files…");
      for (const file of models) {
        if (!await hasModelHeader(file).catch(() => false)) {
          busy(false);
          status.textContent = "";
          showFiles("format");
          fileMsg.textContent = file.name + " · " + fileMsg.textContent;
          files.focus();
          return;
        }
      }
    }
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
      const data = new FormData();
      data.set("kind", cad ? "cad" : "print");
      data.set("requestId", requestId);
      data.set("page", window.location.pathname);
      data.set("email", email.value.trim());
      data.set("message", message.value.trim());
      if (!cad) {
        data.set("quantity", quantity.value.trim());
        for (const file of models) data.append("model", file, file.name);
      }
      status.textContent = cad ? t("Skickar förfrågan…", "Sending your request…") : t("Skickar förfrågan med bilagor…", "Sending your request with attachments…");
      const response = await fetch(endpoint, {
        method: "POST", credentials: "omit", cache: "no-store",
        headers: { "x-print-check": token }, signal: AbortSignal.timeout(120000), body: data,
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true) {
        if (result?.ok !== false) return failed(unconfirmed);
        if (response.status === 403 || response.status === 504) return failed(t("Servern kunde inte verifiera spamskyddet.", "The server could not verify the spam check.") + notSent);
        if (response.status === 503) return failed(t("Mejltjänsten är inte tillgänglig.", "The email service is unavailable.") + notSent);
        if (response.status === 502) return failed(t("Mejltjänsten kunde inte bekräfta leveransen. Kopiera gärna texten och mejla oss direkt.", "The email service could not confirm delivery. You can copy the text and email us directly."));
        if (response.status === 413 || response.status === 422) return failed(fileError(response.status === 413 ? "limit" : "format") + notSent);
        if (response.status === 400 || response.status === 415) return failed(t("Kontrollera e-postadress, antal och meddelandets längd.", "Check your email address, quantities and message length.") + notSent);
        return failed(unconfirmed);
      }
      sent = true;
      form.setAttribute("aria-busy", "false");
      submit.textContent = t("Förfrågan skickad", "Request sent");
      status.textContent = t("Tack! Vi återkommer till din e-postadress.", "Thank you. We’ll reply by email.");
      status.focus();
      track(cad ? "cad_request" : "quote_request", { service: "print", category: "print" });
    } catch {
      if (!sent) failed(unconfirmed);
    }
  });
  update();
  box.dataset.ready = "true";
  for (const element of box.querySelectorAll("[data-quote-controls]")) element.hidden = false;
  if (location.hash === "#" + box.id) requestAnimationFrame(() => box.scrollIntoView({ block: "start" }));
}
