import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { areaServed, origin, renderMarkdown, jsonLd, pageHtml, serviceBodyHtml } from "./seo-html.mjs";
import { buildSeo, htmlFiles, root } from "./build-seo.mjs";
import { onRequest } from "../functions/_middleware.js";
import { checkFiles, hasModelHeader, maxModelBytes } from "../assets/print-models.js";
import { onRequestOptions, onRequestPost } from "../functions/api/print-quote.js";

const read = (file) => readFile(path.join(root, ...file.split("/")), "utf8");
const decode = (value) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map((match) => [match[1].toLowerCase(), decode(match[2])]));
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((match) => attrs(match[0]));
const canonicalOf = (html) => tags(html, "link").find((tag) => tag.rel === "canonical")?.href;
const metaOf = (html, name) => tags(html, "meta").find((tag) => tag.name === name || tag.property === name)?.content;
const schemasOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
const printPairs = [
  ["/print/smaserieproduktion/", "/en/print/small-batch-production/"],
  ["/print/legotillverkning/", "/en/print/contract-manufacturing/"],
  ["/print/alternativ-till-formsprutning/", "/en/print/alternative-to-injection-moulding/"],
  ["/print/fixturer-jiggar/", "/en/print/jigs-and-fixtures/"],
  ["/print/tekniska-plaster/", "/en/print/engineering-plastics/"],
  ["/print/tpu-skummad-tpu/", "/en/print/tpu-foamed-tpu/"],
  ["/print/printfarm/", "/en/print/3d-print-farm-sweden/"],
];
const productionPair = ["/case/smaserieproduktion-3d-print/", "/en/case/small-batch-3d-printing/"];
const endCapPair = ["/case/listavslut-petg/", "/en/case/petg-end-caps/"];
const museumPair = ["/case/moderna-museet-additiv-tillverkning/", "/en/case/moderna-museet-3d-printed-sculptures/"];
const expectedRoutes = [
  "/", "/prototypframtagning/", "/mekatronik/", "/laser/", "/engineering/", "/scan/", "/print/", "/cnc/", "/coding/",
  "/automotive/", "/scooter-conversions/", "/fu-bookkeeping/", "/articles/", "/case/", "/shop/",
  "/en/", "/en/prototyping/", "/en/mechatronics/", "/en/laser/", "/en/engineering/", "/en/scan/", "/en/print/", "/en/cnc/",
  "/en/coding/", "/en/automotive/", "/en/scooter-conversions/", "/en/fu-bookkeeping/",
  "/articles/prototypframtagning-i-malmo/", "/articles/reverse-engineering-reservdelar/",
  "/articles/3d-print-eller-cnc/", "/case/okrossbara-glasogon-prototypframtagning/",
  "/case/quattrini-insug-cad-3d-print/", ...museumPair,
  ...productionPair, ...endCapPair, ...printPairs.flat(),
];
const routeFile = (route) => `${route.slice(1)}index.html`;

test("Markdown produces escaped, indexable HTML without additional H1 headings", () => {
  const html = renderMarkdown("# Title\n\n## Topic\n\nA **bold** *word* and [CAD](/engineering/).\n\n- one\n- two\n\n1. first\n2. next\n\n> quoted\n\n```js\n<script>alert(1)</script>\n```", "Title");
  assert.ok(!html.includes("<h1"));
  assert.match(html, /<h2>Topic<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>word<\/em>/);
  assert.match(html, /<a href="\/engineering\/">CAD<\/a>/);
  assert.match(html, /<ul>[\s\S]*<\/ul>[\s\S]*<ol>/);
  assert.match(html, /&lt;script&gt;/);
  assert.throws(() => renderMarkdown("[unsafe](javascript:alert)"), /Unsupported content URL/);
  assert.throws(() => renderMarkdown("![unsafe](data:image)"), /Unsupported content URL/);
  assert.throws(() => renderMarkdown("```\nunclosed"), /Unclosed/);
  assert.ok(!jsonLd({ text: "</script><script>alert(1)</script>" }).includes("</script><script>"));
});

test("Build is repeatable, respects publication state, and sitemap covers all indexable pages", async () => {
  const before = await read("sitemap.xml");
  await buildSeo();
  assert.equal(await read("sitemap.xml"), before);
  const sitemap = await read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.equal(urls.length, expectedRoutes.length);
  assert.equal(new Set(urls).size, urls.length);
  for (const route of expectedRoutes) assert.ok(urls.includes(origin + route), `Missing sitemap URL: ${route}`);
  for (const excluded of ["/articles/forsta-inlagget/", "/articles/valkommen/", "/case/reverse-engineering-reservdelar/", "/case/mekatronik-ventilstyrning-esp32/", "/case/mekatronisk-prototyp-laser-3d-print/", "/account/", "/login/", "/orders/"]) {
    assert.ok(!urls.includes(origin + excluded), `Private or placeholder page indexed: ${excluded}`);
  }
  for (const sourceKind of ["articles", "cases"]) {
    for (const filename of await readdir(path.join(root, "content", sourceKind))) {
      const entry = JSON.parse(await read(`content/${sourceKind}/${filename}`));
      const route = `/${sourceKind === "cases" ? "case" : "articles"}/${entry.slug}/`;
      if (entry.published) {
        const html = await read(routeFile(route));
        assert.match(html, /Generated by tools\/build-seo/);
        assert.ok(html.includes(decode(entry.title).replaceAll("&", "&amp;")) || html.includes(entry.title));
      } else {
        await assert.rejects(access(path.join(root, routeFile(route))));
      }
    }
  }
  const placeholders = await read("articles/valkommen/index.html");
  assert.equal(metaOf(placeholders, "robots"), "noindex");
  assert.ok(!(await read("articles/index.html")).includes('href="/articles/valkommen/"'));
  for (const file of await htmlFiles()) {
    const html = await readFile(file, "utf8");
    const canonical = canonicalOf(html);
    if (canonical && !/noindex/i.test(metaOf(html, "robots") || "")) assert.ok(urls.includes(canonical), `Missing discovered page ${file}`);
  }
});

test("Landing pages have unique titles/descriptions, one H1, canonical and social metadata", async () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const route of expectedRoutes) {
    const html = await read(routeFile(route));
    const title = decode(html.match(/<title>([^<]+)<\/title>/)?.[1] || "");
    const description = metaOf(html, "description");
    assert.ok(title.length > 10, `Missing title: ${route}`);
    assert.ok(description?.length > 30, `Missing description: ${route}`);
    assert.ok(!titles.has(title), `Duplicate title: ${route}`);
    assert.ok(!descriptions.has(description), `Duplicate description: ${route}`);
    titles.add(title);
    descriptions.add(description);
    assert.equal((html.match(/<h1\b/gi) || []).length, 1, `H1 count: ${route}`);
    assert.equal(canonicalOf(html), origin + route);
    assert.ok(!/noindex/i.test(metaOf(html, "robots") || ""), `Unexpected noindex: ${route}`);
    for (const name of ["og:type", "og:title", "og:description", "og:url", "og:image"]) assert.ok(metaOf(html, name), `Missing ${name}: ${route}`);
    assert.equal(metaOf(html, "og:url"), origin + route);
    assert.match(html, /<script defer src="\/assets\/consent\.js"><\/script>/);
    assert.doesNotMatch(html, /<script[^>]+src="https:\/\/www\.googletagmanager\.com\/gtag\/js/);
    assert.doesNotMatch(html, /gtag\([\x27\x22]config[\x27\x22],\s*[\x27\x22]G-LGJK9XKDZB/);
    schemasOf(html);
  }
  const home = await read("index.html");
  assert.ok(home.includes("Produktutveckling &amp; prototyper i Malmö"));
  assert.ok(home.includes("Från idé till fysisk och uppkopplad lösning"));
  for (const route of ["/", "/en/", "/prototypframtagning/", "/en/prototyping/", "/mekatronik/", "/en/mechatronics/"]) {
    const html = await read(routeFile(route));
    assert.match(html, /Malmö/);
    assert.match(html, /Skåne/);
    assert.match(html, /södra Sverige|southern Sweden/i);
  }
});

test("Hreflang pairs are reciprocal with the Swedish URL as x-default", async () => {
  const pairs = [
    ...printPairs, productionPair, endCapPair, museumPair,
    ["/", "/en/"], ["/prototypframtagning/", "/en/prototyping/"], ["/mekatronik/", "/en/mechatronics/"],
    ...["cnc", "laser", "print", "scan", "engineering", "coding", "automotive", "scooter-conversions", "fu-bookkeeping"].map((slug) => [`/${slug}/`, `/en/${slug}/`]),
  ];
  for (const [sv, en] of pairs) {
    for (const route of [sv, en]) {
      const html = await read(routeFile(route));
      const alternates = tags(html, "link").filter((tag) => tag.hreflang);
      assert.equal(alternates.length, 3, `hreflang count: ${route}`);
      for (const [language, target] of [["sv-se", sv], ["en", en], ["x-default", sv]]) {
        assert.equal(alternates.find((tag) => tag.hreflang === language)?.href, origin + target, `${language}: ${route}`);
      }
    }
  }
});

test("All local links, images and fragments on indexable pages resolve", async () => {
  const problems = [];
  const fileCache = new Map();
  for (const route of expectedRoutes) {
    const html = await read(routeFile(route));
    for (const tag of [...tags(html, "a"), ...tags(html, "img"), ...tags(html, "source"), ...tags(html, "link"), ...tags(html, "script")]) {
      const reference = tag.href || tag.src || tag.srcset?.split(",")[0].trim().split(/\s/)[0];
      if (!reference || /^(mailto|tel|data|javascript):/.test(reference)) continue;
      const url = new URL(reference, origin + route);
      if (url.origin !== origin) continue;
      const targetPath = decodeURIComponent(url.pathname);
      const relative = targetPath.endsWith("/") ? targetPath.slice(1) + "index.html" : targetPath.slice(1);
      const target = path.join(root, ...relative.split("/"));
      try {
        await access(target);
        if (url.hash && relative.endsWith(".html")) {
          if (!fileCache.has(target)) fileCache.set(target, await readFile(target, "utf8"));
          const targetHtml = fileCache.get(target);
          const id = decodeURIComponent(url.hash.slice(1));
          if (!tags(targetHtml, "[a-z][a-z0-9-]*").some((element) => element.id === id || element.name === id)) problems.push(`${route}: missing fragment ${reference}`);
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        problems.push(`${route}: missing target ${reference}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("Service area, company and visible FAQ data are consistent", async () => {
  for (const route of [...printPairs.flat(), "/print/", "/cnc/", "/laser/", "/scan/", "/en/print/", "/en/cnc/", "/en/laser/", "/en/scan/", "/prototypframtagning/", "/en/prototyping/", "/mekatronik/", "/en/mechatronics/"]) {
    const html = await read(routeFile(route));
    const schemas = schemasOf(html);
    const service = schemas.find((schema) => schema["@type"] === "Service");
    assert.ok(service, `Missing Service: ${route}`);
    assert.deepEqual(service.areaServed, areaServed);
    assert.equal(service.provider["@id"], origin + "/#org");
    for (const schema of schemas.filter((item) => item["@type"] === "FAQPage")) {
      for (const question of schema.mainEntity) {
        const visible = decode(html.split("<body>")[1]);
        assert.ok(visible.includes(question.name));
        assert.ok(visible.includes(question.acceptedAnswer.text));
      }
    }
  }
  for (const route of ["/", "/en/"]) {
    const graph = schemasOf(await read(routeFile(route)))[0]["@graph"];
    const company = graph.find((entry) => entry["@id"] === origin + "/#org");
    assert.equal(company["@type"], "ProfessionalService");
    assert.equal(company.address.addressLocality, "Malmö");
    assert.deepEqual(company.areaServed, areaServed);
    assert.ok(company.email);
    assert.ok(company.contactPoint);
    assert.ok(graph.find((entry) => entry["@type"] === "Person" && entry.name === "Malkus Arlemark"));
  }
  for (const slug of ["prototypframtagning-i-malmo", "reverse-engineering-reservdelar", "3d-print-eller-cnc"]) {
    const html = await read(`articles/${slug}/index.html`);
    const schema = schemasOf(html)[0];
    assert.equal(schema["@type"], "BlogPosting");
    assert.ok(schema.datePublished);
    assert.ok(schema.author);
    assert.match(html, /<time datetime=/);
    assert.match(html, /<article class="card"/);
    assert.ok(!html.includes("fetch("));
  }
});

test("Mechatronics integrates mechanics, MicroPython firmware and connected interfaces without publishing an undocumented case", async () => {
  for (const route of ["/", "/en/", "/prototypframtagning/", "/en/prototyping/", "/mekatronik/", "/en/mechatronics/"]) {
    const html = await read(routeFile(route));
    const visible = decode(html.slice(html.indexOf("<body>")));
    for (const term of ["ESP32", "Arduino", "firmware", "e-ink", "RFID/NFC", "BLE", "Wi-Fi"]) {
      assert.ok(visible.toLowerCase().includes(term.toLowerCase()), `${term} missing in visible content: ${route}`);
    }
    assert.match(visible, /mekatron|mechatronic/i);
    assert.match(visible, /systemarkitektur|system architecture/i);
  }
  for (const route of ["/prototypframtagning/", "/en/prototyping/", "/mekatronik/", "/en/mechatronics/", "/coding/", "/en/coding/"]) {
    const html = await read(routeFile(route));
    const visible = decode(html.slice(html.indexOf("<body>")));
    assert.match(visible, /MicroPython/);
    assert.match(visible, /ventilstyrning|valve-control/i);
    assert.match(visible, /iOS/);
    assert.match(visible, /e-ink/i);
    assert.match(visible, /RFID/);
  }
  assert.match(await read("prototypframtagning/index.html"), /<h2>Mekatronik &amp; uppkopplade prototyper<\/h2>/);
  assert.match(await read("en/prototyping/index.html"), /<h2>Mechatronics &amp; connected prototypes<\/h2>/);
  const serviceTypes = ["Mechatronics", "Embedded systems", "Embedded prototyping", "Arduino prototyping", "ESP32 development", "IoT prototyping", "BLE", "Wi-Fi", "RFID", "Connected product development"];
  for (const [serviceRoute, inbound] of [
    ["/mekatronik/", ["/", "/prototypframtagning/", "/engineering/", "/coding/"]],
    ["/en/mechatronics/", ["/en/", "/en/prototyping/", "/en/engineering/", "/en/coding/"]],
  ]) {
    for (const route of inbound) assert.ok(tags(await read(routeFile(route)), "a").some((link) => link.href === serviceRoute), `Missing link ${route} -> ${serviceRoute}`);
    const html = await read(routeFile(serviceRoute));
    const service = schemasOf(html).find((schema) => schema["@type"] === "Service");
    assert.deepEqual(service.serviceType, serviceTypes);
    assert.equal(service.name, serviceRoute === "/mekatronik/" ? "Mekatronik & embedded prototyping" : "Mechatronics & embedded prototyping");
    for (const target of serviceRoute === "/mekatronik/" ? ["/prototypframtagning/", "/engineering/", "/coding/", "/print/"] : ["/en/prototyping/", "/en/engineering/", "/en/coding/", "/en/print/"]) {
      assert.ok(tags(html, "a").some((link) => link.href === target), `Missing service link ${target}`);
    }
  }
  for (const route of ["/", "/en/"]) {
    const company = schemasOf(await read(routeFile(route)))[0]["@graph"].find((entity) => entity["@id"] === origin + "/#org");
    assert.match(company.description, /mekatronik|mechatronics/);
    assert.match(company.description, /ESP32\/Arduino/);
    assert.match(company.description, /RFID\/NFC/);
  }
  const draft = JSON.parse(await read("content/cases/mekatronik-ventilstyrning-esp32.json"));
  assert.equal(draft.published, false);
  assert.match(draft.source_note, /MicroPython/);
  assert.match(draft.body, /MicroPython på ESP32/);
  assert.ok(!(await read("case/index.html")).includes('href="/case/mekatronik-ventilstyrning-esp32/"'));
  assert.match(await read("llms.txt"), /MicroPython firmware on ESP32/);
});

test("Laser services lead with customer benefits and preserve verified capability boundaries", async () => {
  const serviceTypes = ["CO2 laser cutting", "Laser engraving", "Acrylic laser cutting", "Prototype manufacturing", "Rapid prototyping", "Low-volume production"];
  for (const [route, related] of [
    ["/laser/", ["/prototypframtagning/", "/print/", "/cnc/", "/engineering/", "/mekatronik/"]],
    ["/en/laser/", ["/en/prototyping/", "/en/print/", "/en/cnc/", "/en/engineering/", "/en/mechatronics/"]],
  ]) {
    const en = route.startsWith("/en/");
    const html = await read(routeFile(route));
    const visible = decode(html.slice(html.indexOf("<body>")));
    assert.match(html, /Generated by tools\/build-seo/);
    assert.match(visible, /55 W CO₂/);
    assert.match(visible, /600 × 300 mm/);
    assert.match(visible, /3 000 mm/);
    assert.match(visible, /Auto-feed Conveyor: installerad|Auto-feed Conveyor: installed/);
    assert.match(visible, /Riser Base: installerad|Riser Base: installed/);
    assert.match(visible, /aktiva laserbearbetningsbredden på 600 mm|active laser-processing width of 600 mm/);
    assert.match(visible, /PVC\/Vinyl laserskärs inte|PVC\/Vinyl is not laser-cut or laser-engraved/);
    assert.match(visible, /inte garanterad produktionskapacitet|not guaranteed production specifications/);
    assert.doesNotMatch(visible, /20 mm|18 mm|Class 1|klass 1|laserskär plast/i);
    assert.ok(visible.indexOf(en ? "Where CO₂" : "Här gör CO₂") < visible.indexOf("Bambu Lab R1"));
    assert.match(visible, /Transparent akryl|Transparent acrylic/);
    assert.match(visible, /formverktyg|mould tooling/);
    assert.match(visible, /inte ett påstående om ett nytt levererat projekt|not a claim about a newly delivered project/);
    const service = schemasOf(html).find((schema) => schema["@type"] === "Service");
    assert.equal(service.url, origin + route);
    assert.deepEqual(service.serviceType, serviceTypes);
    const links = tags(html, "a");
    for (const target of related) {
      assert.ok(links.some((link) => link.href === target), `Missing laser link ${route} -> ${target}`);
      assert.ok(tags(await read(routeFile(target)), "a").some((link) => link.href === route), `Missing backlink ${target} -> ${route}`);
    }
    assert.ok(tags(await read(routeFile(en ? "/en/" : "/")), "a").some((link) => link.href === route));
    const buttons = links.filter((link) => link.class === "btn");
    assert.equal(buttons.length, 0);
    assert.ok(links.some((link) => link.href === "mailto:m.arlemark@innovatio-brutalis.se"));
  }
  for (const [route, heading] of [["/cnc/", "CNC-bearbetning"], ["/en/cnc/", "CNC Machining"]]) {
    const html = await read(routeFile(route));
    assert.ok(html.includes(`<h1>${heading}</h1>`));
    assert.match(html, /Nestworks C500/);
    assert.match(html, /lasergravera|laser engraving/);
    assert.match(html, /subtraktiv|subtractive/);
  }
  const draft = JSON.parse(await read("content/cases/mekatronisk-prototyp-laser-3d-print.json"));
  assert.equal(draft.published, false);
  assert.ok(!(await read("case/index.html")).includes(draft.slug));
  const documentation = await read("README.md");
  assert.match(documentation, /configuration is \*\*Class 4\*\*/);
  assert.match(documentation, /must not be presented as Class 1 or suitable for unattended operation/);
  const llms = await read("llms.txt");
  assert.ok(llms.includes(origin + "/laser/"));
  assert.match(llms, /Transparent acrylic processing|transparent acrylic processing/);
});

test("Laser navigation and demonstration use the bilingual shared layout", async () => {
  const runtime = await read("assets/site.js");
  const start = runtime.indexOf("  const buildTopbarHTML = () => {");
  const end = runtime.indexOf("  const updatePlayerControlsLabel", start);
  assert.ok(start >= 0 && end > start);
  for (const [route, en] of [["/laser/", false], ["/en/laser/", true]]) {
    const nav = runInNewContext(runtime.slice(start, end) + "\nbuildTopbarHTML();", {
      computeState: () => ({ isEN: en, section: "laser", svUrl: "/laser/", enUrl: "/en/laser/" }),
      document: { querySelector: () => null },
    });
    const links = tags(nav, "a");
    const printIndex = links.findIndex((link) => link.href === (en ? "/en/print/" : "/print/"));
    assert.equal(links[printIndex + 1].href, route);
    assert.ok(links[printIndex + 1].class.split(" ").includes("active"));
    assert.equal(links[printIndex + 2].href, en ? "/en/cnc/" : "/cnc/");
    assert.equal(links[printIndex + 3].href, en ? "/en/scan/" : "/scan/");
    assert.equal(links.filter((link) => link.class === "active" && !["/laser/", "/en/laser/"].includes(link.href)).length, 0);
    assert.ok(nav.includes(`href="${route}">Laser</a>`));
    assert.match(nav, /class="nav-trigger active"[^>]+aria-controls="nav-manufacturing"/);
    const html = await read(routeFile(route));
    const iframe = tags(html, "iframe");
    assert.equal(iframe.length, 1);
    assert.equal(iframe[0]["data-consent-src"], "https://www.youtube-nocookie.com/embed/OryPv1FHqc8");
    assert.equal(iframe[0].src, undefined, "YouTube must not load before a user action");
    assert.equal(iframe[0].loading, "lazy");
    assert.equal(iframe[0].title, "Bambu Lab R1 CO₂ laser demonstration");
    assert.match(html, /loading="lazy" allowfullscreen/);
    assert.match(html, /class="video-feature"><div class="video-frame">/);
    const heading = en ? "See the CO₂ laser in action" : "Se CO₂-lasern i arbete";
    assert.ok(html.indexOf(heading) > html.indexOf(en ? "A prototype does not need" : "En prototyp behöver inte"));
    assert.ok(html.indexOf(heading) < html.indexOf(en ? "<h2>CO₂ laser capability" : "<h2>CO₂-laserkapacitet"));
    assert.match(html, en ? /gaskets, seals and shims in suitable verified laser materials/ : /packningar, tätningar och mellanlägg i lämpliga verifierade lasermaterial/);
    assert.match(html, en ? /exact material grade and compound/ : /exakt materialkvalitet och compound/);
  }
});

test("Consent bootstrap gates analytics and external media", async () => {
  const consent = await read("assets/consent.js");
  assert.match(consent, /G-LGJK9XKDZB/);
  assert.match(consent, /mediaAllowed/);
  assert.match(consent, /analyticsAllowed/);
  assert.match(consent, /analytics_storage:"denied"/);
  assert.match(consent, /analytics_storage:"granted"/);
  assert.match(consent, /data-consent-src/);
  for (const route of expectedRoutes) {
    const html = await read(routeFile(route));
    assert.match(html, /assets\/consent\.js/);
    assert.doesNotMatch(html, /<script[^>]+src="https:\/\/www\.googletagmanager\.com\/gtag\/js/);
    for (const iframe of tags(html, "iframe").filter((tag) => /youtube/i.test(tag.src || tag["data-consent-src"] || ""))) {
      assert.ok(iframe["data-consent-src"], `Premature YouTube iframe source: ${route}`);
      assert.ok(!iframe.src, `YouTube source loaded before consent: ${route}`);
    }
  }
});

test("Grouped navigation keeps all routes and marks parents and children in both languages", async () => {
  const runtime = await read("assets/site.js");
  const start = runtime.indexOf("  const buildTopbarHTML = () => {");
  const end = runtime.indexOf("  const updatePlayerControlsLabel", start);
  for (const en of [false, true]) {
    for (const [section, parent] of [["laser", "manufacturing"], [en ? "mechatronics" : "mekatronik", "development"], ["coding", "projects"]]) {
      const html = runInNewContext(runtime.slice(start, end) + "\nbuildTopbarHTML();", {
        computeState: () => ({ isEN: en, section, svUrl: "/", enUrl: "/en/" }),
        document: { querySelector: () => null },
      });
      const topLabels = [...html.matchAll(/<(?:a class="nav-link[^"]*"[^>]*|button type="button" class="nav-trigger[^"]*"[^>]*)>([^<]+)/g)].map((match) => match[1].trim());
      assert.deepEqual(topLabels, en ? ["Home", "Development", "Manufacturing", "Case studies", "Projects", "Articles", "Shop"] : ["Start", "Utveckling", "Tillverkning", "Case", "Projekt", "Artiklar", "Webshop"]);
      const triggers = tags(html, "button").filter((button) => button["aria-haspopup"] === "true");
      assert.equal(triggers.length, 3);
      assert.equal(triggers.filter((button) => button.class.includes("active"))[0]["aria-controls"], `nav-${parent}`);
      for (const trigger of triggers) {
        assert.equal(trigger["aria-expanded"], "false");
        assert.ok(html.includes(`id="${trigger["aria-controls"]}" hidden`));
      }
      const prefix = en ? "/en/" : "/";
      for (const slug of ["print", "laser", "cnc", "scan", "engineering", "coding", "fu-bookkeeping", "automotive", "scooter-conversions", en ? "prototyping" : "prototypframtagning", en ? "mechatronics" : "mekatronik"]) {
        assert.ok(tags(html, "a").some((link) => link.href === `${prefix}${slug}/`));
      }
      for (const slug of ["shop", "case", "articles"]) {
        assert.ok(tags(html, "a").some((link) => link.href === `/${slug}/${en ? "?lang=en" : ""}`));
      }
      assert.equal(tags(html, "a").filter((link) => link["aria-current"] === "page").length, 1);
      assert.match(html, /class="mobile-nav-toggle" aria-expanded="false" aria-controls="ib-primary-nav"/);
    }
  }
});

test("Service section inserts reject invalid anchors and video IDs and escape text", () => {
  const video = { youtube_id: "OryPv1FHqc8", heading: "<Demo>", intro: "A & B", title: '"Video"' };
  const page = { body: "## Capacity", sections: [{ before_heading: "Capacity", video }] };
  assert.match(serviceBodyHtml(page), /&lt;Demo&gt;/);
  assert.match(serviceBodyHtml(page), /A &amp; B/);
  assert.throws(() => serviceBodyHtml({ ...page, body: "## Other" }), /unique body heading/);
  assert.throws(() => serviceBodyHtml({ ...page, body: "## Capacity\n\n## Capacity" }), /unique body heading/);
  assert.throws(() => serviceBodyHtml({ ...page, sections: [{ before_heading: "Capacity", video: { ...video, youtube_id: '"><script>' } }] }), /Invalid service video/);
  assert.equal(serviceBodyHtml({ body: "Plain" }), renderMarkdown("Plain"));
});

test("Only print pages offer batch quote buttons and preserve direct email contact", async () => {
  for (const route of expectedRoutes) {
    const html = await read(routeFile(route));
    const print = /^\/(?:en\/)?print\//.test(route);
    const anchor = route.startsWith("/en/") ? "#contact" : "#kontakt";
    const events = tags(html, "a").filter((link) => link["data-ga-event"] === "quote_request");
    assert.equal(events.length, 0, "Opening an email app must not count as a submission");
    if (print) {
      assert.match(html, /data-print-inquiry/);
      assert.doesNotMatch(html, /<input[^>]*\bchecked\b/i);
      assert.equal(tags(html, "button").filter(btn => btn.type === "submit").length, 1);
      assert.equal(tags(html,"input").filter(input => input.type === "email").length, 1);
      assert.match(html, /<textarea data-message required/);
      assert.match(html, /data-copy/);
      const email = new URL(tags(html, "a").find(a => a.href?.includes("?subject=")).href);
      assert.equal(email.protocol, "mailto:");
      assert.equal(email.pathname, "m.arlemark@innovatio-brutalis.se");
      assert.equal(email.searchParams.has("body"), false);
      assert.match(email.searchParams.get("subject"), /Offertförfrågan|Quote request/);
      assert.ok(html.includes('href="mailto:m.arlemark@innovatio-brutalis.se">m.arlemark@innovatio-brutalis.se</a>'));
      assert.ok(html.includes('class="btn print-primary" href="' + anchor + '"'));
      assert.ok(!tags(html,"input").some(input => input.type === "checkbox" || input.type === "number"));
      assert.ok(tags(html,"input").some(input => input.type === "text" && input.id === "quote-quantity"));
      assert.match(html, /type="file"[^>]+accept="\.step,\.stp,\.stl,\.3mf" multiple required/);
      assert.match(html, /data-switch/);
      assert.match(html, /data-gmail href="https:\/\/mail.google.com\/mail\//);
    }
    for (const link of tags(html, "a")) {
      const isButton = (link.class || "").split(/\s+/).includes("btn");
      const url = new URL(link.href, origin + route);
      const isContact = url.protocol === "mailto:" || (url.origin === origin && ["#kontakt", "#contact"].includes(url.hash));
      if (isButton && isContact) {
        assert.ok(print && link.class === "btn print-primary", route);
        assert.equal(link.href, anchor, route);
      }
    }
    assert.doesNotMatch(html, /Skicka en projektförfrågan|Send a project inquiry/);
  }
  for (const lang of ["sv", "en"]) {
    const html = pageHtml({ route: "/laser/", title: "Laser", description: "Description", heading: "Laser", lang }, "");
    assert.ok(html.includes(`<h2>${lang === "en" ? "Contact" : "Kontakt"}</h2>`));
    assert.ok(html.includes('href="mailto:m.arlemark@innovatio-brutalis.se">m.arlemark@innovatio-brutalis.se</a>'));
    assert.doesNotMatch(html, /class="btn"|quote_request/);
  }
});

test("Both production hubs expose real examples, order questions, the illustrated fleet and all topics without JS", async () => {
  for (const [i, route] of ["/print/", "/en/print/"].entries()) {
    const hub = await read(routeFile(route));
    const home = await read(i ? "en/index.html" : "index.html");
    assert.ok(tags(home, "a").some(link => link.class?.includes("print-primary") && link.href === route));
    const catalog = schemasOf(home)[0]["@graph"].find(item => item.hasOfferCatalog).hasOfferCatalog;
    assert.ok(catalog.itemListElement.some(entry => entry.itemOffered["@id"] === origin + route + "#service"));
    assert.equal(schemasOf(hub).find(item => item["@type"] === "FAQPage").mainEntity.length, 6);
    assert.ok(hub.includes('href="' + productionPair[i] + '"'));
    for (const pair of printPairs) assert.ok(hub.includes('href="' + pair[i] + '"'));
    assert.ok(hub.indexOf('src="/assets/print/serie.webp"') < hub.indexOf('src="/assets/print/printfarm.webp"'));
    for (const page of [hub, await read(routeFile(printPairs.at(-1)[i]))]) {
      const body = page.split("<body>")[1];
      assert.match(body, /<figcaption>Illustration/);
      assert.match(body, i ? /three H2S and two X1 Carbon/ : /tre H2S och två X1 Carbon/);
    }
  }
  for (const route of expectedRoutes) assert.doesNotMatch(await read(routeFile(route)), /assets\/3d-print-farm\.jpeg/);
});

test("Workshop photos, end caps, SnapJack and vehicle work are available in both languages", async () => {
  for (const [i, route] of ["/print/", "/en/print/"].entries()) {
    const hub = await read(routeFile(route));
    const caps = await read(routeFile(endCapPair[i]));
    const vehicle = await read(routeFile(i ? "/en/automotive/" : "/automotive/"));
    const details = await Promise.all(printPairs.map(pair => read(routeFile(pair[i]))));
    const images = tags([hub, caps, vehicle, ...details].join("\n"), "img");
    for (const name of ["listavslut-serie", "listavslut-monterat", "luftflodesmodell", "luftflodesmodell-detalj", "tunnvaggig-pp", "snapjack", "audi-a2-hogtalaradaptrar"]) {
      assert.ok(images.some(img => img.src === "/assets/print/" + name + ".webp" && img.alt.length > 20), name);
    }
    assert.ok(hub.includes('href="' + endCapPair[i] + '"'));
    assert.match(caps, /PETG/);
    assert.match(caps, i ? /silver-grey/ : /silvergrå/);
    assert.match(vehicle, /Audi A2 TDI/);
    assert.match(details.join(" "), i ? /liquid reservoir/ : /vätskebehållare/);
    const snapjack = details.find(html => html.includes('id="snapjack"'));
    assert.ok(snapjack && tags(snapjack, "a").some(tag => tag.href?.startsWith("https://www.instagram.com/getsnapjack")));
    const prototyping = await read(routeFile(i ? "/en/prototyping/" : "/prototypframtagning/"));
    for (const html of [hub, prototyping, snapjack]) {
      const body = html.split("<body>")[1];
      assert.match(body, /SnapJack/);
      assert.match(body, /CrossFit/);
      assert.match(body, i ? /appearance model/i : /utseendemodell/i);
      assert.match(body, i ? /functional prototype/i : /funktionsmodell/i);
      if (html !== snapjack) assert.ok(tags(body, "a").some(tag => tag.href === new URL(canonicalOf(snapjack)).pathname + "#snapjack"));
    }
    for (const html of details) {
      const example = schemasOf(html)[0].subjectOf;
      if (!example) continue;
      const body = html.split("<body>")[1];
      assert.ok(body.includes('id="' + new URL(example.url).hash.slice(1) + '"'));
      assert.ok(decode(body).includes(example.name));
      for (const src of example.image) assert.ok(tags(body,"img").some(img => origin + img.src === src));
    }
  }
});

test("Laser click tracking uses the shared event handler once per event in both languages", async () => {
  const runtime = await read("assets/site.js");
  const start = runtime.indexOf('  document.addEventListener("click", (event) => {', runtime.indexOf("  const gaEvent ="));
  const end = runtime.indexOf("  const gaThrottle", start);
  assert.ok(start >= 0 && end > start, "Shared analytics click handler not found");
  for (const route of ["/laser/", "/en/laser/"]) {
    const events = [];
    let click;
    runInNewContext(runtime.slice(start, end), {
      URL,
      window: { location: { href: origin + route, origin } },
      document: { addEventListener: (type, handler) => { assert.equal(type, "click"); click = handler; } },
      shouldNoopApp: () => false,
      computeState: () => ({ section: "laser" }),
      gaEvent: (name, params) => events.push({ name, params }),
    });
    const check = (href, explicit, expected) => {
      events.length = 0;
      const link = { dataset: explicit ? { gaEvent: explicit } : {}, textContent: "Discuss your part", getAttribute: () => href, hasAttribute: () => false };
      click({ target: { closest: () => link } });
      assert.deepEqual(events.map(({ name }) => name).sort(), expected.sort(), `${route} -> ${href}`);
      assert.ok(events.every(({ params }) => params.service === "laser" && params.category === "laser"));
    };
    check(route === "/laser/" ? "#kontakt" : "#contact", "quote_request", ["contact_click", "service_cta_click", "laser_page_cta", "quote_request", "laser_quote_request"]);
    check("mailto:m.arlemark@innovatio-brutalis.se", "quote_request", ["contact_click", "email_click", "service_cta_click", "laser_page_cta", "quote_request", "laser_quote_request"]);
    const prefix = route.startsWith("/en/") ? "/en/" : "/";
    check(prefix + (prefix === "/" ? "prototypframtagning/" : "prototyping/"), "", ["laser_to_prototyping_click"]);
    check(prefix + "cnc/", "", ["laser_to_cnc_click"]);
    check(prefix + "print/", "", ["laser_to_print_click"]);
    check("https://example.com/cnc/", "", []);
    check(prefix + "engineering/", "", []);
  }
  const events = [];
  let click;
  runInNewContext(runtime.slice(start, end), {
    URL,
    window: { location: { href: origin + "/print/", origin } },
    document: { addEventListener: (_, handler) => { click = handler; } },
    shouldNoopApp: () => false,
    computeState: () => ({ section: "print" }),
    gaEvent: (name) => events.push(name),
  });
  const link = { dataset: { gaEvent: "quote_request" }, textContent: "Contact", getAttribute: () => "#kontakt", hasAttribute: () => false };
  click({ target: { closest: () => link } });
  assert.deepEqual(events.sort(), ["contact_click", "quote_request", "service_cta_click"]);
});

test("Case facts and new material offerings are backed by the supplied sources", async () => {
  const production = await read("case/smaserieproduktion-3d-print/index.html");
  assert.match(production, /2 000/);
  assert.ok(production.includes("https://lnkd.in/p/ds24hSAD"));
  const productionImage = "/assets/st%C3%A4ll.jpeg";
  assert.ok(tags(production, "img").some((image) => image.src === productionImage && image.alt.includes("ställ")));
  assert.equal(metaOf(production, "og:image"), origin + productionImage);
  assert.equal(metaOf(production, "twitter:image"), origin + productionImage);
  assert.equal(schemasOf(production)[0].image, origin + productionImage);
  assert.ok(tags(await read("case/index.html"), "img").some((image) => image.src === productionImage));
  assert.doesNotMatch(production, /Verkstadsbilden|processbild/);
  const museum = await read("case/moderna-museet-additiv-tillverkning/index.html");
  for (const url of museumPair) {
    const page = await read(routeFile(url));
    assert.match(page, /40 (skulpturer|sculptures)/);
    assert.match(page, /moderna-museet-skulptur\.webp/);
    assert.doesNotMatch(page, /cirka 40|around 40/i);
  }
  assert.match(museum, /As Things Stand/);
  assert.ok(museum.includes("https://lnkd.in/p/dpaWkmS5"));
  const museumImage = "/assets/ogboh-emeka_As-things-stand.jpg";
  assert.ok(tags(museum, "img").some((image) => image.src === museumImage && image.alt.includes("As Things Stand")));
  assert.equal(metaOf(museum, "og:image"), origin + museumImage);
  assert.equal(metaOf(museum, "twitter:image"), origin + museumImage);
  assert.equal(schemasOf(museum)[0].image, origin + museumImage);
  assert.ok(tags(await read("case/index.html"), "img").some((image) => image.src === museumImage));
  assert.doesNotMatch(museum, /printerfarm|inte installationen/);
  for (const route of ["/print/", "/en/print/"]) {
    const html = await read(routeFile(route));
    assert.ok(html.includes("https://lnkd.in/p/dHxgf5sr"));
    assert.ok(html.includes("https://lnkd.in/p/dADy7REa"));
    assert.match(html, /skummad TPU|Foamed TPU/i);
    assert.match(html, /PP/);
    assert.match(html, /0[.,]2 mm/);
  }
});

test("Private pages are noindex; robots permit search but not GPTBot training", async () => {
  for (const file of ["account/index.html", "login/index.html", "orders/index.html", "admin/index.html", "shop/checkout.html", "callback.html", "404.html", "maintenance.html"]) {
    assert.match(metaOf(await read(file), "robots"), /noindex/);
  }
  const robots = await read("robots.txt");
  assert.match(robots, /User-agent: OAI-SearchBot\s+Allow: \//);
  assert.match(robots, /User-agent: GPTBot\s+Disallow: \//);
  assert.match(robots, /User-agent: \*\s+Allow: \//);
  assert.match(robots, /Sitemap: https:\/\/www\.innovatio-brutalis\.se\/sitemap.xml/);
  assert.match(await read("llms.txt"), /Product development/);
});

test("Noindex headers preserve API/payment responses and maintenance behavior", async () => {
  for (const pathname of ["/api/fu/pull", "/api/fu/ack", "/api/orders", "/pay/token", "/account/", "/shop/checkout.html", "/admin/"]) {
    const response = await onRequest({
      env: {}, request: new Request("https://innovatio-brutalis.com" + pathname),
      next: async () => new Response('{"ok":true}', { status: 201, headers: { "content-type": "application/json", "access-control-allow-origin": "https://fu-bookkeeping.se", "set-cookie": "session=test; HttpOnly" } }),
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
    assert.equal(response.headers.get("access-control-allow-origin"), "https://fu-bookkeeping.se");
    assert.equal(response.headers.get("set-cookie"), "session=test; HttpOnly");
    assert.equal(await response.text(), '{"ok":true}');
  }
  const publicResponse = await onRequest({ env: {}, request: new Request(origin + "/print/"), next: async () => new Response("public") });
  assert.equal(publicResponse.headers.get("X-Robots-Tag"), null);
  const maintenance = await onRequest({ env: { MAINTENANCE_MODE: "1" }, request: new Request(origin + "/print/"), next: async () => { throw new Error("Unexpected next"); } });
  assert.equal(maintenance.status, 503);
  assert.equal(maintenance.headers.get("retry-after"), "3600");
  const api = await onRequest({ env: { MAINTENANCE_MODE: "1" }, request: new Request(origin + "/api/fu/pull"), next: async () => new Response("api") });
  assert.equal(api.status, 200);
  assert.equal(api.headers.get("X-Robots-Tag"), "noindex");
  assert.equal(await api.text(), "api");
});

test("JavaScript syntax is valid", () => {
  for (const file of ["assets/site.js", "assets/print-quote.js", "assets/print-models.js", "functions/api/print-quote.js", "tools/build-seo.mjs", "tools/seo-html.mjs", "tools/print-seo.mjs", "functions/_middleware.js"]) {
    execFileSync(process.execPath, ["--check", path.join(root, ...file.split("/"))], { stdio: "pipe" });
  }
});

test("Only validated enquiries from the site can reach the fixed workshop address", async (t) => {
  const mockEnv = { EMAIL_PROVIDER: "resend", TURNSTILE_SECRET: "test", RESEND_API_KEY: "test" };
  const source = "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;";
  const step = new File([source], "Kåpa-v2.STEP");
  const mesh = new Uint8Array(84+50*1000);
  new DataView(mesh.buffer).setUint32(80,1000,true);
  const stl = new File([mesh],"lock.stl");
  const inquiry = {
    kind:"print", quantity: "12 höljen och 24 lock", page: "/en/print/small-batch-production/",
    email: "customer@example.org", message: "Twelve test fixtures",
    requestId: "11111111-2222-4333-8444-333333333333",
  };
  const context = (fields = {}, env = {}, from = origin, method = "POST", files = [step,stl]) => {
    const body = new FormData();
    for (const [k,v] of Object.entries({ ...inquiry, ...fields })) body.set(k,v);
    for (const file of files) body.append("model",file);
    return {
      env: { ...mockEnv, ...env },
      request: new Request("https://innovatio-brutalis.pages.dev/api/print-quote", {
        method, headers: { origin: from, "x-print-check": "test" }, body: method === "POST" ? body : null,
      }),
    };
  };
  const calls = [];
  let action = "print_quote", hostname = new URL(origin).hostname, delivered = true, verifierOnline = true;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      if (!verifierOnline) throw new Error("Verifier offline");
      return Response.json({ success: true, action, hostname });
    }
    assert.equal(url, "https://api.resend.com/emails");
    calls.push({ payload: JSON.parse(opts.body), key: opts.headers["Idempotency-Key"] });
    return new Response("{}", { status: delivered ? 200 : 503 });
  });
  const preflight = onRequestOptions(context({}, {}, origin, "OPTIONS"));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await onRequestPost(context({}, {}, "https://example.org"))).status, 403);
  assert.match(preflight.headers.get("access-control-allow-headers"), /x-print-check/);
  const missingCheck = context();
  missingCheck.request.headers.delete("x-print-check");
  assert.equal((await onRequestPost(missingCheck)).status,403);
  for (const fields of [{ quantity: "" }, { quantity: "1\n2" }, { kind: "cad" }, { kind:"other" },
    { email: "x@t.io\nbcc:hello@example.org" }, { message: " " }, { page: "/shop/" }]) {
    assert.equal((await onRequestPost(context(fields))).status, 400);
  }
  for (const files of [[], [new File(["test"],"x.exe")], [new File(["text"],"x.stl")], [step,step]]) {
    assert.equal((await onRequestPost(context({}, {}, origin, "POST", files))).status,422);
  }
  assert.equal(checkFiles([new File([new Uint8Array(maxModelBytes+1)],"big.stl")]), "limit");
  assert.equal(checkFiles(Array(6).fill(stl)), "limit");
  assert.ok(await hasModelHeader(new File(["solid item\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0"],"item.stl")));
  assert.ok(!await hasModelHeader(new File(["not a 3mf"],"part.3mf")));
  action = "login";
  assert.equal((await onRequestPost(context())).status, 403);
  action = "print_quote";
  hostname = "example.org";
  assert.equal((await onRequestPost(context())).status, 403);
  hostname = new URL(origin).hostname;
  assert.equal((await onRequestPost(context({}, { EMAIL_PROVIDER: "disabled" }))).status, 503);
  assert.equal((await onRequestPost(context({}, { DEV_MODE: true, TURNSTILE_SECRET: "" }))).status, 403);
  verifierOnline = false;
  const unavailable = await onRequestPost(context());
  assert.equal(unavailable.status, 504);
  assert.deepEqual(await unavailable.json(), { ok: false });
  verifierOnline = true;
  assert.equal(calls.length, 0);
  delivered = false;
  assert.equal((await onRequestPost(context())).status, 502);
  delivered = true;
  const response = await onRequestPost(context({ to: "other@example.org" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].key, calls[1].key);
  assert.ok(calls[1].key.includes(inquiry.requestId));
  const { payload } = calls[1];
  assert.deepEqual(payload.to, ["m.arlemark@innovatio-brutalis.se"]);
  assert.equal(payload.reply_to, inquiry.email);
  assert.ok(payload.text.includes(inquiry.quantity));
  assert.equal(payload.attachments.length,2);
  assert.equal(payload.attachments[0].filename, "1-Kåpa-v2.step");
  assert.equal(Buffer.from(payload.attachments[0].content,'base64').toString(),source);
  assert.deepEqual(Buffer.from(payload.attachments[1].content,'base64'),Buffer.from(mesh));
  const help = await onRequestPost(context({kind:"cad", quantity:""}, {}, origin, "POST", []));
  assert.equal(help.status,200);
  assert.equal(calls[2].payload.attachments,undefined);
  assert.match(calls[2].payload.subject,/CAD/);
  assert.doesNotMatch(calls[2].payload.text,/Antal/);
  assert.ok(payload.text.includes(inquiry.message));
});
