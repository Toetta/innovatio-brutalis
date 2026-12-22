import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { areaServed, escapeHtml as esc, origin, pageHtml, renderMarkdown } from "./seo-html.mjs";

const quantities = [25, 100, 400];
const address = "m.arlemark@innovatio-brutalis.se";
const routeFor = (slug, lang) => `${lang === "en" ? "/en" : ""}/print/${slug ? slug + "/" : ""}`;
const caseRoute = (en) => en ? "/en/case/small-batch-3d-printing/" : "/case/smaserieproduktion-3d-print/";

function quoteHtml(page, en) {
  const subject = (en ? "Quote request" : "Offertförfrågan") + " – " + page.label;
  const t = (sv, english) => en ? english : sv;
  return `<section class="print-quote" id="${en ? "contact" : "kontakt"}" data-card-id="contact" data-print-inquiry data-language="${page.lang}" data-subject="${esc(subject)}">
      <div>
        <p class="print-label">Innovatio Brutalis · Malmö</p>
        <h2>${t("Begär offert på 3D-print", "Request a 3D printing quote")}</h2>
        <p>${t("Välj ett antal eller jämför flera. Vi återkommer med styckpris och leveranstid.", "Choose one quantity or compare several. We’ll reply with unit prices and a lead time.")}</p>
        <fieldset data-quote-controls hidden>
          <legend>${t("Vilka antal vill du ha pris på?", "Which quantities should we quote?")}</legend>
          <div class="quote-options">
            ${quantities.map(q => `<label><input type="checkbox" autocomplete="off" value="${q}"> ${q} ${t("st", "pcs")}</label>`).join("\n            ")}
            <label class="print-custom">${t("Eget antal", "Other quantity")} <input type="number" inputmode="numeric" min="1" step="1" autocomplete="off" aria-describedby="quote-count" placeholder="${t("Antal", "Qty")}"></label>
          </div>
          <output id="quote-count" aria-live="polite">${t("Inget antal valt", "No quantity selected")}</output>
        </fieldset>
      </div>
      <form data-quote-controls hidden novalidate autocomplete="off" method="post">
        <label>${t("Din e-post", "Your email")}<input type="email" autocomplete="email" required maxlength="254" placeholder="${t("namn@foretag.se", "name@company.com")}"></label>
        <label>${t("Vad vill du tillverka?", "What would you like to make?")}<textarea data-message required maxlength="2400" rows="5" placeholder="${t("Beskriv detaljen, viktiga mått, material och önskat leveransdatum. Vid återbeställning, ange gärna filversion.", "Describe the part, critical dimensions, material and delivery date. For a repeat order, include the file revision.")}"></textarea></label>
        <div data-verification></div>
        <button class="btn print-primary" type="submit">${t("Skicka offertförfrågan", "Send quote request")}</button>
        <p class="quote-feedback" tabindex="-1" role="status" aria-live="polite"></p>
        <small>${t("Vi använder din e-post för att svara. Formuläret skyddas av Cloudflare Turnstile.", "We use your email to reply. This form is protected by Cloudflare Turnstile.")} <a href="/integritet/#offert">${t("Integritet", "Privacy (in Swedish)")}</a></small>
      </form>
      <div class="quote-alternative">
        <p class="quote-files">${t("Vill du bifoga STEP, STL, ritning eller foto? Skicka filerna med ditt eget mejlprogram.", "Have a STEP file, STL, drawing or photo? Send attachments using your own email app.")}</p>
        <a href="mailto:${address}">${address}</a>
        <details data-quote-controls hidden>
          <summary>${t("Använd eget mejl eller kopiera texten", "Use your email app or copy the text")}</summary>
          <label>${t("Ditt mejlutkast", "Your draft")}<textarea data-draft rows="7" readonly></textarea></label>
          <button type="button" class="btn" data-copy>${t("Kopiera text", "Copy text")}</button>
          <a data-mail href="mailto:${address}?subject=${encodeURIComponent(subject)}">${t("Öppna i mejlprogram", "Open email app")}</a>
          <small role="status" data-copy-status></small>
        </details>
      </div>
    </section>`;
}

function farmFigure(en, hero = false) {
  const alt = en ? "Two X1 Carbon and three H2S printers on a workbench" : "Två X1 Carbon och tre H2S på en arbetsbänk";
  const caption = en ? "Illustration of the planned five-printer setup in Malmö." : "Illustration av den planerade maskinparken i Malmö.";
  return `<figure class="print-farm">
      <img src="/assets/print/printfarm.webp" width="1672" height="941" alt="${alt}" ${hero ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
      <figcaption>${caption}</figcaption>
    </figure>`;
}

function heroHtml(page, en, hub) {
  const farm = page.image.endsWith("/printfarm.webp");
  const proof = en ? "units of one part made in repeat batches" : "exemplar av samma detalj i återkommande serier";
  const hubUrl = routeFor("", page.lang);
  const cta = en ? "Request a batch quote" : "Begär offert på en serie";
  return `<section class="print-intro${hub ? " print-hub" : farm ? " print-wide" : ""}">
      <div class="print-copy">
        <p class="print-label">${hub ? (en ? "Innovatio Brutalis · Small-batch production" : "Innovatio Brutalis · Småserier i teknisk plast") : `<a href="${hubUrl}">← ${en ? "3D printing in Malmö" : "3D-print i Malmö"}</a>`}</p>
        <h1>${esc(page.heading)}</h1>
        <p>${esc(page.intro)}</p>
        <a class="btn print-primary" href="#${en ? "contact" : "kontakt"}">${cta}</a>
        ${hub ? `<a class="print-fact" href="${caseRoute(en)}"><strong>${en ? "2,000+" : "2 000+"}</strong><span>${proof} <span aria-hidden="true">→</span></span></a>` : ""}
      </div>
      ${farm ? farmFigure(en, true) : `<img src="${page.image}"${page.image.endsWith("/serie.webp") ? ' srcset="/assets/print/serie-560.webp 560w, /assets/print/serie.webp 1095w" sizes="(max-width: 760px) 100vw, 450px"' : ""} alt="${esc(page.image_alt)}" fetchpriority="high">`}
    </section>`;
}

function projectsHtml(en, page) {
  const gallery = ["inlet1.jpg", "inlet2.jpg", "inlet3.jpg", "inlet4.jpg", "quattrini-anvisning.jpg", "quattrini.PDF"];
  return `<section class="print-work" id="${en ? "projects" : "projekt"}" data-card-id="projects">
      <h2>${en ? "From our workshop" : "Från verkstaden"}</h2>
      <div class="print-samples">
        ${page.projects.map(item => `<article data-card-id="${item.id}" id="${item.id}">
          <a class="print-photo" href="/assets/print/${item.photo}.webp"><img loading="lazy" decoding="async" src="/assets/print/${item.photo}.webp" alt="${esc(item.alt)}"></a>
          <h3>${esc(item.heading)}</h3>
          ${renderMarkdown(item.body)}
          ${item.id === "project-quattrini-inlet" ? `<details><summary>${en ? "Design, photos and assembly" : "Konstruktion, foton och montering"}</summary>
          ${renderMarkdown(page.inlet)}
          <p>${gallery.map((file, i) => `<a href="/assets/${file}">${i < 4 ? (en ? "Photo " : "Bild ") + (i + 1) : i === 4 ? (en ? "Drawing" : "Ritning") : (en ? "Assembly guide (PDF)" : "Monteringsanvisning (PDF)")}</a>`).join(" · ")}</p></details>` : ""}
        </article>`).join("\n        ")}
      </div>
      <details class="print-videos" data-card-id="print-sidebar"><summary>${en ? "Videos and a fitted instrument mount" : "Filmer och monterat instrumentfäste"}</summary>
        <div class="print-samples">
          <video aria-label="${en ? "3D printing in progress" : "Pågående 3D-utskrift"}" controls preload="none" playsinline><source src="/assets/Bambu_video.mp4" type="video/mp4"></video>
          <a href="/assets/Mini%20Guage.jpg"><img src="/assets/Mini%20Guage.jpg" alt="${en ? "3D-printed gauge mount fitted in a Mini" : "3D-printat instrumentfäste monterat i en Mini"}" loading="lazy"></a>
          <div class="video-frame"><iframe data-consent-src="https://www.youtube-nocookie.com/embed/Eci4iFoyoS4" title="${en ? "3D printing" : "3D-utskrift"}" loading="lazy" allowfullscreen></iframe></div>
        </div>
      </details>
    </section>`;
}

function exampleHtml(example, en) {
  if (!example) return "";
  const { id, heading, body, photos } = example;
  if (!/^[a-z0-9-]+$/.test(id) || !heading || !body || !photos?.length) throw new Error("Incomplete workshop example");
  return `<section class="print-example" id="${id}">
      <div>
        <p class="print-label">${en ? "From our workshop" : "Från verkstaden"}</p>
        <h2>${esc(heading)}</h2>
        ${renderMarkdown(body)}
      </div>
      <div class="print-photos">
        ${photos.map(({ photo, alt, portrait }) => {
          if (!/^[a-z0-9-]+$/.test(photo) || !alt) throw new Error("Invalid workshop image");
          const src = "/assets/print/" + photo + ".webp";
          return `<a href="${src}" class="print-photo"><img src="${src}" loading="lazy" decoding="async" width="${portrait ? 1152 : 1536}" height="${portrait ? 1536 : 1152}" alt="${esc(alt)}"></a>`;
        }).join("\n        ")}
      </div>
    </section>`;
}

function pageContent(page, en, hub, links) {
  const group = hub ? (en ? "What would you like to make?" : "Vad vill ni tillverka?") : (en ? "Related services" : "Relaterade tjänster");
  const directory = `<nav class="print-directory" aria-labelledby="topics">
      <h2 id="topics">${group}</h2>
      <div class="print-links">${links.map(link => `
        <a href="${routeFor(link.slug, page.lang)}"><strong>${esc(link.label)}</strong><span>${esc(link.summary)}</span></a>`).join("")}
      </div>
    </nav>`;
  const example = exampleHtml(page.example, en);
  if (!hub) return `<article class="print-story">${renderMarkdown(page.body)}</article>${example ? "\n    " + example : ""}
    ${directory}`;
  return `${directory}
    ${projectsHtml(en, page)}
    ${farmFigure(en)}
    <div class="print-info" data-card-id="print-capacity" id="print-kapacitet">
      <section id="${en ? "equipment" : "utrustning"}" data-card-id="equipment">${renderMarkdown(page.body)}</section>
      <section data-card-id="print-details">${renderMarkdown(page.materials)}</section>
    </div>
    <section class="print-faq" id="${en ? "questions" : "fragor"}">
      <h2>${en ? "Questions about ordering 3D-printed parts" : "Vanliga frågor om att beställa 3D-print"}</h2>
      ${page.faq.map(({question, answer}) => `<details><summary>${esc(question)}</summary><p>${esc(answer)}</p></details>`).join("\n      ")}
      <p>${en ? 'Missing one side of a pair? <a href="/en/scan/#mirror">How we can mirror an existing part</a>.' : 'Saknas ena halvan av ett par? <a href="/scan/#spegling">Så kan vi spegelvända en befintlig detalj</a>.'}</p>
    </section>`;
}

export function productionCase(entry) {
  const en = entry.lang === "en";
  const variants = entry.image_variants ? ` srcset="${esc(entry.image_variants)}" sizes="(max-width:760px) 100vw, 450px"` : "";
  const hero = `<section class="print-intro print-case">
      <div class="print-copy">
        <p class="print-label"><a href="${en ? "/en/print/" : "/print/"}">← ${en ? "3D printing" : "3D-print"}</a> · ${en ? "Project" : "Projekt"}</p>
        <h1>${esc(entry.title)}</h1>
        <p>${esc(entry.description)}</p>
        <p class="print-byline">${esc(entry.author || "Innovatio Brutalis")} · Malmö</p>
      </div>
      <img src="${esc(entry.image)}"${variants} fetchpriority="high" alt="${esc(entry.image_alt)}">
    </section>`;
  const content = `<article class="print-story">
      ${renderMarkdown(entry.body, entry.title)}
    </article>`;
  return { hero, content };
}

// Keep translated routes, links and navigation together. The compiled pages work without JavaScript.
export async function printPages(dir) {
  const docs = new Map();
  for (const name of (await readdir(dir)).filter(name => name.endsWith(".json")).sort()) {
    const source = path.join(dir, name);
    const doc = JSON.parse(await readFile(source, "utf8"));
    for (const lang of ["sv", "en"]) {
      const entry = doc[lang];
      if (!entry?.body || !entry.alt || !entry.title || !entry.heading ||
          !(name === "index.json" ? entry.slug === "" : /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug))) {
        throw new Error(`Invalid print content in ${source} (${lang})`);
      }
    }
    docs.set(name.slice(0, -5), { ...doc, source });
  }
  const pages = new Map();
  for (const [key, doc] of docs) {
    for (const lang of ["sv", "en"]) {
      const hub = key === "index";
      const en = lang === "en";
      const entry = doc[lang];
      const route = routeFor(entry.slug, lang);
      if (pages.has(route)) throw new Error("Duplicate print route " + route);
      const page = {
        ...entry, lang, route, alternate: routeFor(doc[en ? "sv" : "en"].slug, en ? "sv" : "en"),
        title: entry.title + " | Innovatio Brutalis", image: "/assets/print/" + doc.photo + ".webp",
        image_alt: entry.alt, nav: "print",
      };
      const related = doc.links.map(id => docs.get(id));
      const schema = {
        "@context": "https://schema.org", "@type": "Service", "@id": origin + route + "#service",
        name: page.heading, serviceType: doc.services,
        provider: { "@id": origin + "/#org", "@type": "ProfessionalService", name: "Innovatio Brutalis", url: origin + "/" },
        areaServed, url: origin + route, description: page.description, image: origin + page.image,
      };
      if (page.example) {
        schema.subjectOf = {
          "@type": "CreativeWork", name: page.example.heading, inLanguage: en ? "en" : "sv-SE",
          url: origin + route + "#" + page.example.id,
          image: page.example.photos.map(item => origin + "/assets/print/" + item.photo + ".webp"),
        };
      }
      const schemas = [schema];
      if (hub) schemas.push({
        "@context": "https://schema.org", "@type": "FAQPage",
        "@id": origin + route + (en ? "#questions" : "#fragor"), inLanguage: en ? "en" : "sv-SE",
        mainEntity: page.faq.map(({question, answer}) => ({
          "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      });
      const html = pageHtml(page, pageContent(page, en, hub, related.map(item => item[lang])), schemas, {
        hero: heroHtml(page, en, hub), contact: quoteHtml(page, en), cta: en ? "Get a quote" : "Begär offert",
      });
      pages.set(route, { route, html, files: [doc.source, ...related.map(item => item.source)] });
    }
  }
  return [...pages.values()];
}
