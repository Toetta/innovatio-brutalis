(() => {
  // Enforce canonical host (keeps URLs consistent with <link rel="canonical">)
  try {
    if (window.location.hostname === "innovatio-brutalis.se") {
      const target = "https://www.innovatio-brutalis.se" + window.location.pathname + window.location.search + window.location.hash;
      window.location.replace(target);
      return;
    }
  } catch (_) {}

  const lower = (s) => (typeof s === "string" ? s.toLowerCase() : "");
  const legacyArticleUrl = (url) => {
    if (!/^\/articles\/(?:index\.html)?$/.test(url.pathname)) return url;
    const slug = url.hash.replace(/^#\/?/, "");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return url;
    const target = new URL(url);
    target.pathname = `/articles/${slug}/`;
    target.hash = "";
    return target;
  };
  const initialArticleUrl = legacyArticleUrl(new URL(window.location.href));
  if (initialArticleUrl.href !== window.location.href) {
    window.location.replace(initialArticleUrl.href);
    return;
  }
  window.addEventListener("hashchange", () => {
    const target = legacyArticleUrl(new URL(window.location.href));
    if (target.href !== window.location.href) window.location.replace(target.href);
  });
  const normalizeSiteSettings = (doc) => ((doc && typeof doc === "object") ? doc : {});
  let cachedSiteSettings = null;
  let siteSettingsPromise = null;

  const loadSiteSettingsSync = () => {
    try {
      if (cachedSiteSettings) return cachedSiteSettings;
      const xhr = new XMLHttpRequest();
      xhr.open("GET", "/content/site.json", false);
      xhr.send(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        cachedSiteSettings = normalizeSiteSettings(JSON.parse(xhr.responseText || "{}"));
      } else {
        cachedSiteSettings = {};
      }
    } catch (_) {
      cachedSiteSettings = {};
    }
    return cachedSiteSettings;
  };

  const redirectToMaintenanceIfEnabled = () => {
    try {
      const pathLower = lower(window.location.pathname || "");
      if (pathLower === "/maintenance.html") return false;
      if (pathLower.startsWith("/admin/")) return false;
      if (pathLower.startsWith("/admin-custom/")) return false;
      if (pathLower.startsWith("/api/")) return false;

      const settings = loadSiteSettingsSync();
      if (!settings?.maintenance_mode) return false;

      window.location.replace("/maintenance.html");
      return true;
    } catch (_) {
      return false;
    }
  };

  if (redirectToMaintenanceIfEnabled()) return;

  const shouldNoopApp = () => {
    try {
      const pathLower = lower(window.location.pathname || "");
      if (pathLower.startsWith("/assets/")) return true;

      // FU-Bookkeeping: only disable the main-site runtime on the actual app pages (served from /assets).
      // The landing pages under /fu-bookkeeping/ should still get the global topbar + Spotify player.
      if (pathLower.startsWith("/assets/fu-bookkeeping")) return true;
      if (lower(document.body?.dataset?.app || "") === "fu-bookkeeping") return true;
      return false;
    } catch (_) {
      return true;
    }
  };

  const fetchJSON = async (url) => {
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const loadSiteSettings = async () => {
    try {
      if (cachedSiteSettings) return cachedSiteSettings;
      if (siteSettingsPromise) return siteSettingsPromise;
      siteSettingsPromise = fetchJSON("/content/site.json")
        .then((doc) => {
          cachedSiteSettings = normalizeSiteSettings(doc);
          return cachedSiteSettings;
        })
        .catch(() => {
          cachedSiteSettings = {};
          return cachedSiteSettings;
        })
        .finally(() => {
          siteSettingsPromise = null;
        });
      return siteSettingsPromise;
    } catch (_) {
      cachedSiteSettings = {};
      siteSettingsPromise = null;
      return cachedSiteSettings;
    }
  };

  const applySiteSettings = (settings) => {
    try {
      const s = (settings && typeof settings === "object") ? settings : {};
      const header = document.getElementById("ib-site-header");
      if (!header) return;
      header.classList.toggle("is-compact", !!s.topbar_compact);
    } catch (_) {}
  };

  // --- Helpers ---
  const computeState = () => {
    const pathname = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const langOverride = (params.get("lang") || "").toLowerCase();

    // Normalize only directory-like paths (avoid corrupting file paths like /assets/foo.html)
    const norm = (p) => {
      if (p.endsWith("/")) return p;
      const last = p.split("/").filter(Boolean).slice(-1)[0] || "";
      return last.includes(".") ? p : (p + "/");
    };

    const path = norm(pathname);

    // Detect language: /en/ prefix => EN, otherwise SV
    let isEN = path.startsWith("/en/");
    if (langOverride === "en") isEN = true;
    if (langOverride === "sv") isEN = false;
    const root = isEN ? "/en/" : "/";

    // Map "current section" based on pathname
    let section = (() => {
      const p = path.replace(/^\/en\//, "/");
      const parts = p.split("/").filter(Boolean);
      return parts[0] || ""; // "" means home
    })();

    // Allow pages to override which nav item should be marked active.
    try {
      const override = document.querySelector('meta[name="ib-nav-section"]')?.getAttribute("content")?.trim();
      if (override) section = override;
    } catch (_) {}

    // Where to switch language (paired pages)
    let svUrl = pathname.startsWith("/assets/")
      ? `${pathname}?lang=sv`
      : path.replace(/^\/en\//, "/");

    let enUrl = pathname.startsWith("/assets/")
      ? `${pathname}?lang=en`
      : (path.startsWith("/en/") ? path : "/en" + path);
    // Use the canonical translation pair from the current page, including after PJAX.
    const alternatePath = (lang) => {
      const href = document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`)?.getAttribute("href");
      return href ? new URL(href, window.location.href).pathname : "";
    };
    const svPage = alternatePath("sv-se");
    const enPage = alternatePath("en");
    if (svPage && enPage) {
      svUrl = svPage;
      enUrl = enPage;
    }

    // Some sections are shared between languages and don't exist under /en/.
    // For those, switch language using the `?lang=` override.
    try {
      const pathLower = lower(path);
      const shouldUseQueryLang = pathLower.startsWith("/shop/") || pathLower.startsWith("/articles/") || pathLower.startsWith("/case/");
      if (shouldUseQueryLang && !(svPage && enPage)) {
        const withLang = (lang) => {
          const next = new URLSearchParams(window.location.search);
          next.set("lang", lang);
          const qs = next.toString();
          return qs ? `${pathname}?${qs}` : pathname;
        };
        svUrl = withLang("sv");
        enUrl = withLang("en");
      }
    } catch (_) {}

    return { pathname, path, isEN, root, section, svUrl, enUrl };
  };

  const buildTopbarHTML = () => {
    const { isEN, section, svUrl, enUrl } = computeState();

    const navItems = [
      { key: "",        labelSV: "Start",        labelEN: "Home",          hrefSV: "/",              hrefEN: "/en/" },
      { type: "group", key: "development", labelSV: "Utveckling", labelEN: "Development", children: [
        { key: isEN ? "prototyping" : "prototypframtagning", labelSV: "Prototyper", labelEN: "Prototyping", hrefSV: "/prototypframtagning/", hrefEN: "/en/prototyping/" },
        { key: isEN ? "mechatronics" : "mekatronik", labelSV: "Mekatronik", labelEN: "Mechatronics", hrefSV: "/mekatronik/", hrefEN: "/en/mechatronics/" },
        { key: "engineering", labelSV: "Engineering", labelEN: "Engineering", hrefSV: "/engineering/", hrefEN: "/en/engineering/" },
      ] },
      { type: "group", key: "manufacturing", labelSV: "Tillverkning", labelEN: "Manufacturing", children: [
        { key: "print", labelSV: "3D-print", labelEN: "3D Printing", hrefSV: "/print/", hrefEN: "/en/print/" },
        { key: "laser", labelSV: "Laser", labelEN: "Laser", hrefSV: "/laser/", hrefEN: "/en/laser/" },
        { key: "cnc", labelSV: "CNC", labelEN: "CNC", hrefSV: "/cnc/", hrefEN: "/en/cnc/" },
        { key: "scan", labelSV: "3D-scanning", labelEN: "3D Scanning", hrefSV: "/scan/", hrefEN: "/en/scan/" },
      ] },
      { key: "case", labelSV: "Case", labelEN: "Case studies", hrefSV: "/case/", hrefEN: "/case/?lang=en" },
      { type: "group", key: "projects", labelSV: "Projekt", labelEN: "Projects", children: [
        { key: "coding", labelSV: "AI + CODING", labelEN: "AI + CODING", hrefSV: "/coding/", hrefEN: "/en/coding/" },
        { key: "fu-bookkeeping", labelSV: "FU-Bookkeeping", labelEN: "FU-Bookkeeping", hrefSV: "/fu-bookkeeping/", hrefEN: "/en/fu-bookkeeping/" },
        { key: "automotive", labelSV: "Automotive", labelEN: "Automotive", hrefSV: "/automotive/", hrefEN: "/en/automotive/" },
        { key: "scooter-conversions", labelSV: "Scooter-konverteringar", labelEN: "Scooter Conversions", hrefSV: "/scooter-conversions/", hrefEN: "/en/scooter-conversions/" },
      ] },
      { key: "articles", labelSV: "Artiklar", labelEN: "Articles", hrefSV: "/articles/", hrefEN: "/articles/?lang=en" },
      { key: "shop", labelSV: "Webshop", labelEN: "Shop", hrefSV: "/shop/", hrefEN: "/shop/?lang=en" },
    ];

    const renderNavItem = (item, child = false) => {
      const label = isEN ? item.labelEN : item.labelSV;
      if (item.type === "group") {
        const active = item.children.some((entry) => entry.key === section);
        return `<div class="nav-group">
          <button type="button" class="nav-trigger${active ? " active" : ""}" aria-haspopup="true" aria-expanded="false" aria-controls="nav-${item.key}">${label} <span aria-hidden="true">▾</span></button>
          <div class="nav-dropdown" id="nav-${item.key}" hidden>${item.children.map((entry) => renderNavItem(entry, true)).join("")}</div>
        </div>`;
      }
      const href  = isEN ? item.hrefEN  : item.hrefSV;
      const active = item.key === section;
      return `<a class="${child ? "nav-dropdown-item" : "nav-link"}${active ? " active" : ""}"${active ? ' aria-current="page"' : ""} href="${href}">${label}</a>`;
    };
    const navLinks = navItems.map((item) => renderNavItem(item)).join("");
    let contactLink = "";

    // Preserve page-controlled contact shortcuts outside the seven main choices.
    try {
      const ctaLabel = document.querySelector('meta[name="ib-topbar-cta-label"]')?.getAttribute("content")?.trim();
      const ctaHref = document.querySelector('meta[name="ib-topbar-cta-href"]')?.getAttribute("content")?.trim();
      if (ctaLabel && ctaHref) {
        contactLink = `<a class="nav-contact" href="${ctaHref}">${ctaLabel}</a>`;
      }
    } catch (_) {}

    const langLinks = `
      <a ${!isEN ? 'class="active"' : ""} href="${svUrl}">SV</a>
      <a ${isEN ? 'class="active"' : ""} href="${enUrl}">EN</a>
    `;

    return `
      <header class="site-header" id="ib-site-header">
        <div class="topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-nav-toggle" aria-expanded="false" aria-controls="ib-primary-nav"><span aria-hidden="true">☰</span> ${isEN ? "Menu" : "Meny"}</button>
            <nav class="site-nav" id="ib-primary-nav" aria-label="${isEN ? "Main navigation" : "Huvudnavigation"}">
              ${navLinks}
            </nav>
            <nav class="lang" aria-label="Language">
              ${langLinks}
            </nav>
            ${contactLink}
          </div>

          <div class="topbar-right" aria-label="Spotify">
            <div class="spotify-bar">
              <div id="ib-spotify-panel" class="spotify-panel"></div>
            </div>
          </div>
        </div>
      </header>
    `;
  };

  const updatePlayerControlsLabel = () => {
    try {
      const { isEN } = computeState();
      const prevBtn = document.getElementById("ib-spotify-prev-mini");
      const nextBtn = document.getElementById("ib-spotify-next-mini");
      if (prevBtn) prevBtn.setAttribute("aria-label", isEN ? "Previous track" : "Föregående låt");
      if (nextBtn) nextBtn.setAttribute("aria-label", isEN ? "Next track" : "Nästa låt");
    } catch (_) {}
  };

  // Update existing topbar without re-rendering the whole header.
  // This is critical to avoid detaching the Spotify iframe from the DOM,
  // which can pause/stop playback in some browsers.
  const updateTopbarInPlace = (mount) => {
    try {
      const m = mount || document.getElementById("site-topbar");
      if (!m) return false;
      const curHeader = m.querySelector("#ib-site-header");
      if (!curHeader) return false;

      const tmp = document.createElement("div");
      tmp.innerHTML = buildTopbarHTML();
      const nextHeader = tmp.querySelector("#ib-site-header");
      if (!nextHeader) return false;

      const curNav = curHeader.querySelector("nav.site-nav");
      const nextNav = nextHeader.querySelector("nav.site-nav");
      if (curNav && nextNav) curNav.innerHTML = nextNav.innerHTML;

      const curLang = curHeader.querySelector("nav.lang");
      const nextLang = nextHeader.querySelector("nav.lang");
      if (curLang && nextLang) curLang.innerHTML = nextLang.innerHTML;
      curHeader.querySelector(".nav-contact")?.remove();
      const nextContact = nextHeader.querySelector(".nav-contact");
      if (nextContact) curHeader.querySelector(".topbar-left").appendChild(nextContact);
      curHeader.classList.remove("nav-open");
      const mobileToggle = curHeader.querySelector(".mobile-nav-toggle");
      mobileToggle.textContent = nextHeader.querySelector(".mobile-nav-toggle").textContent;
      mobileToggle.setAttribute("aria-expanded", "false");

      const curToggle = curHeader.querySelector("#ib-spotify-toggle");
      const nextToggle = nextHeader.querySelector("#ib-spotify-toggle");
      if (curToggle && nextToggle) {
        // Preserve any wiring state on the existing button.
        curToggle.textContent = nextToggle.textContent;
        const title = nextToggle.getAttribute("title") || "";
        if (title) curToggle.setAttribute("title", title);
      }

      return true;
    } catch (_) {
      return false;
    }
  };

  const wireGroupedNavigation = () => {
    const mobile = window.matchMedia("(max-width: 900px)");
    const setGroupOpen = (group, open) => {
      group.querySelector(".nav-trigger").setAttribute("aria-expanded", String(open));
      group.querySelector(".nav-dropdown").hidden = !open;
    };
    const closeGroups = (except = null) => {
      document.querySelectorAll("#ib-site-header .nav-group").forEach((group) => {
        if (group !== except) setGroupOpen(group, false);
      });
    };
    const closeMobile = () => {
      const header = document.getElementById("ib-site-header");
      header.classList.remove("nav-open");
      header.querySelector(".mobile-nav-toggle").setAttribute("aria-expanded", "false");
    };
    const openGroup = (group) => {
      closeGroups(group);
      setGroupOpen(group, true);
    };
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const toggle = target.closest(".mobile-nav-toggle");
      if (toggle) {
        const open = toggle.getAttribute("aria-expanded") !== "true";
        closeGroups();
        toggle.setAttribute("aria-expanded", String(open));
        toggle.closest(".site-header").classList.toggle("nav-open", open);
        updateTopbarHeightVar();
        return;
      }
      const trigger = target.closest(".nav-trigger");
      if (trigger) {
        const group = trigger.closest(".nav-group");
        if (trigger.getAttribute("aria-expanded") === "true") setGroupOpen(group, false);
        else openGroup(group);
      } else if (!target.closest(".nav-group")) {
        closeGroups();
      }
      if (!target.closest("#ib-site-header") || target.closest("#ib-site-header a")) {
        closeGroups();
        closeMobile();
      }
    });
    document.addEventListener("pointerover", (event) => {
      if (mobile.matches || event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const group = event.target.closest(".nav-group");
      if (group && !group.contains(event.relatedTarget)) openGroup(group);
    });
    document.addEventListener("pointerout", (event) => {
      if (mobile.matches || event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const group = event.target.closest(".nav-group");
      if (group && !group.contains(event.relatedTarget) && !group.contains(document.activeElement)) setGroupOpen(group, false);
    });
    document.addEventListener("focusin", (event) => {
      if (mobile.matches || !(event.target instanceof Element)) return;
      closeGroups(event.target.closest(".nav-group"));
    });
    document.addEventListener("keydown", (event) => {
      if (!(event.target instanceof Element)) return;
      const group = event.target.closest(".nav-group");
      if (event.key === "ArrowDown" && event.target.matches(".nav-trigger")) {
        event.preventDefault();
        openGroup(group);
        group.querySelector("a").focus();
      }
      if (event.key === "Escape") {
        const header = document.getElementById("ib-site-header");
        const openGroupElement = header.querySelector('.nav-trigger[aria-expanded="true"]');
        if (!openGroupElement && !header.classList.contains("nav-open")) return;
        event.preventDefault();
        const focus = group?.querySelector(".nav-trigger") || openGroupElement || header.querySelector(".mobile-nav-toggle");
        closeGroups();
        if (!openGroupElement) closeMobile();
        focus.focus();
      }
    });
    mobile.addEventListener("change", () => {
      const focused = document.activeElement;
      closeGroups();
      closeMobile();
      if (focused?.closest("#ib-primary-nav")) {
        const header = document.getElementById("ib-site-header");
        (mobile.matches ? header.querySelector(".mobile-nav-toggle") : header.querySelector(".site-nav a")).focus();
      }
    });
  };

  // Removed: external "next" button (>>) – Spotify's own player controls are used.

  const wireSpotifyHeaderToggle = () => {
    // The Spotify player should always be visible; no toggle button.
    return;
  };

  const refreshTopbar = () => {
    // Inject into #site-topbar.
    // If a page forgot to include the mount node, create it at the top of the main container.
    let mount = document.getElementById("site-topbar");
    if (!mount) {
      const container = document.querySelector(".container") || document.body;
      mount = document.createElement("div");
      mount.id = "site-topbar";
      container.insertBefore(mount, container.firstChild);
    }

    // If we already have a topbar, update it in place to avoid interrupting Spotify.
    try {
      if (updateTopbarInPlace(mount)) {
        wireSpotifyHeaderToggle();
        try { placeSpotifyPlayerInHeader(); } catch (_) {}
        try { updatePlayerControlsLabel(); } catch (_) {}
        try { loadSiteSettings().then(applySiteSettings).catch(() => {}); } catch (_) {}
        return;
      }
    } catch (_) {}

    // IMPORTANT: the Spotify player is a persistent DOM node.
    // Since we re-render the topbar via innerHTML, detach the player first
    // so it doesn't get destroyed when it's currently mounted inside the topbar.
    let persistentSpotifyPlayer = null;
    try {
      persistentSpotifyPlayer = document.getElementById("ib-spotify-player");
      // NOTE: Do NOT fully detach the iframe/controller from the DOM; that can
      // cause playback to stop/restart in some browsers. Move it to <body>
      // temporarily so re-rendering the topbar won't destroy it.
      if (persistentSpotifyPlayer && persistentSpotifyPlayer.parentNode) {
        if (persistentSpotifyPlayer.parentNode !== document.body) {
          document.body.appendChild(persistentSpotifyPlayer);
        }
      }
    } catch (_) {
      persistentSpotifyPlayer = null;
    }

    mount.innerHTML = buildTopbarHTML();

    // The player is already in the DOM (moved to body above); just place it.

    wireSpotifyHeaderToggle();
    try { placeSpotifyPlayerInHeader(); } catch (_) {}
    try { loadSiteSettings().then(applySiteSettings).catch(() => {}); } catch (_) {}
  };

  const ensureMainRegion = () => {
    try {
      const container = document.querySelector(".container");
      if (!container) return null;
      const topbarMount = document.getElementById("site-topbar");
      if (!topbarMount) return null;

      const player = document.getElementById("ib-spotify-player");

      let main = document.getElementById("ib-main");
      if (!main) {
        main = document.createElement("div");
        main.id = "ib-main";

        // Move all existing container children except the topbar mount into #ib-main.
        // This keeps the header/player persistent while PJAX swaps only the page content.
        const nodes = Array.from(container.childNodes);
        for (const n of nodes) {
          if (n === topbarMount) continue;
          if (player && n === player) continue;
          main.appendChild(n);
        }
        container.appendChild(main);
      }

      // Ensure ordering: header -> main
      if (container.firstChild !== topbarMount) {
        container.insertBefore(topbarMount, container.firstChild);
      }

      if (topbarMount.nextElementSibling !== main) {
        container.insertBefore(main, topbarMount.nextSibling);
      }

      return { container, topbarMount, main };
    } catch (_) {
      return null;
    }
  };

  const placeSpotifyPlayerInHeader = () => {
    try {
      const root = document.getElementById("ib-spotify-player");
      if (!root) return;

      const panel = document.getElementById("ib-spotify-panel");
      if (panel) {
        if (root.parentNode !== panel) panel.appendChild(root);
      } else {
        // Fallback: keep it just above the main content.
        const shell = ensureMainRegion();
        if (!shell) return;
        const { container, topbarMount, main } = shell;
        if (root.parentNode !== container) container.insertBefore(root, main);
        if (topbarMount.nextElementSibling !== root) container.insertBefore(root, topbarMount.nextSibling);
      }
    } catch (_) {}
  };

  // Keep the persistent Spotify player mounted even if some other script
  // re-renders the topbar or swaps DOM during navigation.
  const wireSpotifyAutoRemount = () => {
    try {
      if (window.__IB_SPOTIFY_REMOUNT_WIRED) return;
      window.__IB_SPOTIFY_REMOUNT_WIRED = true;

      let scheduled = false;
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        const run = () => {
          scheduled = false;
          try { placeSpotifyPlayerInHeader(); } catch (_) {}
          try { updateTopbarHeightVar(); } catch (_) {}
          try { updatePlayerHeightVar(); } catch (_) {}
        };
        try { requestAnimationFrame(run); } catch (_) { try { setTimeout(run, 0); } catch (_) {} }
      };

      // Re-mount on focus/visibility changes (common after magic-link/login and bfcache restores)
      try { window.addEventListener("focus", schedule, { passive: true }); } catch (_) {}
      try {
        document.addEventListener("visibilitychange", () => {
          try {
            if (document.visibilityState === "visible") schedule();
          } catch (_) {}
        }, { passive: true });
      } catch (_) {}

      // Observe the topbar subtree; if it gets replaced, re-append the player to the new panel.
      try {
        if (typeof MutationObserver === "function") {
          const mount = document.getElementById("site-topbar");
          if (mount) {
            const mo = new MutationObserver(() => {
              schedule();
            });
            mo.observe(mount, { childList: true, subtree: true });
          }
        }
      } catch (_) {}

      // Initial best-effort mount.
      schedule();
    } catch (_) {}
  };

  const updateTopbarHeightVar = () => {
    try {
      const topbar = document.querySelector("#site-topbar .topbar") || document.getElementById("site-topbar");
      if (!topbar) return;
      const h = Math.max(0, Math.ceil(topbar.getBoundingClientRect().height || topbar.offsetHeight || 0));
      document.documentElement.style.setProperty("--ib-topbar-h", `${h}px`);
    } catch (_) {}
  };

  const updatePlayerHeightVar = () => {
    try {
      const p = document.getElementById("ib-spotify-player");
      if (!p) {
        document.documentElement.style.setProperty("--ib-player-h", "0px");
        return;
      }

      const style = window.getComputedStyle ? window.getComputedStyle(p) : null;
      const hidden = (style && style.display === "none") || p.style.display === "none";
      if (hidden) {
        document.documentElement.style.setProperty("--ib-player-h", "0px");
        return;
      }

      const h = Math.max(0, Math.ceil(p.getBoundingClientRect().height || p.offsetHeight || 0));
      document.documentElement.style.setProperty("--ib-player-h", `${h}px`);
    } catch (_) {
      try { document.documentElement.style.setProperty("--ib-player-h", "0px"); } catch (_) {}
    }
  };

  const wireFixedUiAutoMeasure = () => {
    try {
      if (window.__IB_FIXED_UI_MEASURE_WIRED) return;
      window.__IB_FIXED_UI_MEASURE_WIRED = true;

      const schedule = () => {
        try { updateTopbarHeightVar(); } catch (_) {}
        try { updatePlayerHeightVar(); } catch (_) {}
      };

      // Observe size changes (e.g. Spotify embed loads and changes height)
      if (typeof ResizeObserver === "function") {
        const ro = new ResizeObserver(() => {
          try { schedule(); } catch (_) {}
        });
        try {
          const topbar = document.querySelector("#site-topbar .topbar") || document.getElementById("site-topbar");
          if (topbar) ro.observe(topbar);
        } catch (_) {}
        try {
          const player = document.getElementById("ib-spotify-player");
          if (player) ro.observe(player);
        } catch (_) {}
      }

      // Catch iframe load in fallback mode
      try {
        document.addEventListener("load", (e) => {
          try {
            const el = e && e.target;
            if (!el || el.tagName !== "IFRAME") return;
            if (!el.closest || !el.closest("#ib-spotify-player")) return;
            schedule();
            try { requestAnimationFrame(schedule); } catch (_) {}
            try { setTimeout(schedule, 120); } catch (_) {}
          } catch (_) {}
        }, true);
      } catch (_) {}
    } catch (_) {}
  };

  refreshTopbar();
  wireGroupedNavigation();
  ensureMainRegion();
  updateTopbarHeightVar();
  updatePlayerHeightVar();
  wireFixedUiAutoMeasure();
  wireSpotifyAutoRemount();

  // Delegation keeps the editable quote link working after internal navigation.
  // All fields stay in the browser until the visitor sends their own email.
  document.documentElement.classList.add("ib-has-js");
  const updateQuote = (box) => {
    const link = box.querySelector("a[data-quote-template]");
    const quantities = Array.from(box.querySelectorAll("input:checked"), (item) => item.value);
    const other = box.querySelector('input[type="number"]');
    if (other.value && other.validity.valid) quantities.push(String(other.valueAsNumber));
    const list = [...new Set(quantities)].join(", ") || "___";
    link.setAttribute("href", link.dataset.quoteTemplate.replace("__QTY__", encodeURIComponent(list)));
  };
  document.addEventListener("input", (event) => {
    const box = event.target.closest?.("[data-print-quote]");
    if (box) updateQuote(box);
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[data-quote-template]");
    if (!link) return;
    const box = link.closest("[data-print-quote]");
    if (!box.querySelector('input[type="number"]').reportValidity()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    updateQuote(box);
  }, { capture: true });

  // --- Analytics (GA4 via gtag) ---
  const gaEvent = (name, params = {}) => {
    try {
      if (shouldNoopApp()) return;
      if (typeof window.gtag !== "function") return;
      const safeParams = (params && typeof params === "object") ? params : {};
      window.gtag("event", String(name), {
        ...safeParams,
        page_location: window.location.href,
        page_path: window.location.pathname || undefined,
      });
    } catch (_) {}
  };

  document.addEventListener("click", (event) => {
    if (shouldNoopApp()) return;
    const link = event.target?.closest?.("a[href]");
    if (!link) return;
    const href = link.getAttribute("href");
    const url = new URL(href, window.location.href);
    const { section } = computeState();
    const service = link.dataset.gaService || section || "home";
    const params = { service, category: link.dataset.gaCategory || service, link_text: (link.textContent || "").trim().slice(0, 80) };
    const events = new Set();
    const isContact = /^mailto:|^tel:/i.test(href) || (url.origin === window.location.origin && /^#(?:kontakt|contact)$/.test(url.hash));
    if (isContact) {
      events.add("contact_click");
      if (href.startsWith("mailto:")) events.add("email_click");
      if (["engineering", "print", "scan", "cnc", "laser", "coding", "automotive", "scooter-conversions", "prototypframtagning", "prototyping", "mekatronik", "mechatronics"].includes(section)) events.add("service_cta_click");
      if (["prototypframtagning", "prototyping", "mekatronik", "mechatronics"].includes(section)) events.add("prototype_page_cta");
      if (section === "laser") events.add("laser_page_cta");
    }
    if (section === "laser" && url.origin === window.location.origin) {
      if (["/prototypframtagning/", "/en/prototyping/"].includes(url.pathname)) events.add("laser_to_prototyping_click");
      if (["/cnc/", "/en/cnc/"].includes(url.pathname)) events.add("laser_to_cnc_click");
      if (["/print/", "/en/print/"].includes(url.pathname)) events.add("laser_to_print_click");
    }
    if (url.origin === window.location.origin && /^\/(?:en\/)?case\/[^/]+\/$/.test(url.pathname)) events.add("case_click");
    if (link.hasAttribute("download") || /\.(?:pdf|step|stp|stl|zip)$/i.test(url.pathname)) events.add("file_download");
    const explicit = link.dataset.gaEvent;
    if (["quote_request", "service_cta_click", "prototype_page_cta"].includes(explicit)) events.add(explicit);
    if (section === "laser" && explicit === "quote_request") events.add("laser_quote_request");
    for (const name of events) gaEvent(name, params);
  }, { capture: true });

  const gaThrottle = (() => {
    const last = new Map();
    return (key, minMs) => {
      try {
        const now = Date.now();
        const prev = Number(last.get(key) || 0);
        if (prev && (now - prev) < (Number(minMs) || 0)) return false;
        last.set(key, now);
        return true;
      } catch (_) {
        return true;
      }
    };
  })();

  // Keep the measured topbar height accurate as layout changes (wrapping, zoom, resize).
  try {
    const scheduleTopbarMeasure = () => {
      try { updateTopbarHeightVar(); } catch (_) {}
      try { updatePlayerHeightVar(); } catch (_) {}
      try { requestAnimationFrame(() => { try { updateTopbarHeightVar(); } catch (_) {} }); } catch (_) {}
      try { requestAnimationFrame(() => { try { updatePlayerHeightVar(); } catch (_) {} }); } catch (_) {}
      try { setTimeout(() => { try { updateTopbarHeightVar(); } catch (_) {} }, 120); } catch (_) {}
      try { setTimeout(() => { try { updatePlayerHeightVar(); } catch (_) {} }, 120); } catch (_) {}
    };

    window.addEventListener("resize", scheduleTopbarMeasure, { passive: true });
    window.addEventListener("orientationchange", scheduleTopbarMeasure, { passive: true });
    scheduleTopbarMeasure();
  } catch (_) {}

  // Persistent Spotify embed player (survives PJAX navigation)
  if (!shouldNoopApp()) {
    try {
      const PLAYER_HEIGHT_PX = 80;
      const PLAYLIST_HEIGHT_PX = 152;
      const PLAYER_GAP_PX = 12;

      // If the bar is made wider (CSS tweak), the default 80px-height embed can look
      // visually tiny (especially the play button). Bump height slightly on wider bars.
      const PLAYER_HEIGHT_WIDE_PX = 96;
      const PLAYER_WIDE_MIN_WIDTH_PX = 560;

      const getPlayerEmbedWidth = () => {
        try {
          const inner = document.querySelector("#ib-spotify-player .ib-spotify-player__inner");
          const w = inner?.getBoundingClientRect?.().width;
          return Number(w || 0);
        } catch (_) {
          return 0;
        }
      };

      const getPlayerHeightPx = () => {
        try {
          return getPlayerEmbedWidth() >= PLAYER_WIDE_MIN_WIDTH_PX ? PLAYER_HEIGHT_WIDE_PX : PLAYER_HEIGHT_PX;
        } catch (_) {
          return PLAYER_HEIGHT_PX;
        }
      };

      // Best-effort: make it harder to click through the embed and open Spotify.
      // NOTE: This cannot fully hide the underlying Spotify URL (it exists in iframe src),
      // but sandboxing can block popups/top-navigation from inside the iframe in most browsers.
      const SPOTIFY_IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms";
      const hardenSpotifyIframe = (iframe) => {
        try {
          if (!iframe || iframe.tagName !== "IFRAME") return;
          iframe.setAttribute("sandbox", SPOTIFY_IFRAME_SANDBOX);
          iframe.setAttribute("referrerpolicy", "no-referrer");
        } catch (_) {}
      };
      const wireSpotifyIframeHardening = (() => {
        let wired = false;
        let observer = null;
        return () => {
          if (wired) return;
          wired = true;
          try {
            const host = document.getElementById("ib-spotify-embed");
            if (!host) return;

            try {
              const existing = host.querySelectorAll("iframe");
              for (const iframe of existing) hardenSpotifyIframe(iframe);
            } catch (_) {}

            observer = new MutationObserver((mutations) => {
              try {
                for (const m of mutations || []) {
                  for (const node of m.addedNodes || []) {
                    try {
                      if (node && node.tagName === "IFRAME") hardenSpotifyIframe(node);
                      else if (node && node.querySelectorAll) {
                        const iframes = node.querySelectorAll("iframe");
                        for (const iframe of iframes) hardenSpotifyIframe(iframe);
                      }
                    } catch (_) {}
                  }
                }
              } catch (_) {}
            });
            observer.observe(host, { childList: true, subtree: true });
          } catch (_) {}
        };
      })();

      let cachedTrackUrls = null;
      let cachedTrackUrlsPromise = null;

      let iframeApi = null;
      let embedController = null;
      let autoAdvanceArmed = true;
      let autoAdvanceLockUntil = 0;

      // Playback state tracking (best-effort)
      let lastPlaybackIsPaused = null;
      let lastPlaybackPos = 0;

      let gaLastPaused = null;
      let gaLastTrackUri = null;
      let gaLastEmbedSrc = null;

      const markSpotifyUsedOnce = (reason, extra = {}) => {
        try {
          const key = "ib_spotify_used_fired";
          if (String(sessionStorage.getItem(key) || "") === "1") return;
          sessionStorage.setItem(key, "1");
          gaEvent("spotify_player_used", {
            reason: String(reason || "interaction"),
            ...((extra && typeof extra === "object") ? extra : {}),
          });
        } catch (_) {
          // If sessionStorage fails, still attempt to send once (throttled)
          try {
            if (gaThrottle("spotify_used_fallback", 2000)) {
              gaEvent("spotify_player_used", { reason: String(reason || "interaction") });
            }
          } catch (_) {}
        }
      };

      const contentTypeFromUri = (uri) => {
        const s = String(uri || "");
        if (s.startsWith("spotify:track:")) return "track";
        if (s.startsWith("spotify:playlist:")) return "playlist";
        return "unknown";
      };

      const trackIdFromSpotifyUri = (uri) => {
        try {
          const s = String(uri || "");
          if (!s.startsWith("spotify:track:")) return null;
          const id = s.split(":")[2];
          return id || null;
        } catch (_) {
          return null;
        }
      };

      const inferTrackUriFromPlaybackEvent = (e) => {
        try {
          const cand = e?.data?.track?.uri || e?.data?.item?.uri || e?.data?.uri;
          if (typeof cand === "string" && cand.startsWith("spotify:")) return cand;
        } catch (_) {}
        try {
          const saved = String(sessionStorage.getItem("ib_spotify_uri") || "").trim();
          if (saved) return saved;
        } catch (_) {}
        return null;
      };

      const inferArtworkUrlFromPlaybackEvent = (e) => {
        try {
          const u = e?.data?.track?.imageUrl;
          if (typeof u === "string" && u.startsWith("http")) return u;
        } catch (_) {}
        try {
          const uri = e?.data?.track?.imageUri;
          if (typeof uri === "string" && uri.startsWith("spotify:image:")) {
            const id = uri.split(":")[2];
            if (id) return `https://i.scdn.co/image/${id}`;
          }
        } catch (_) {}
        try {
          const u = e?.data?.item?.images?.[0]?.url;
          if (typeof u === "string" && u.startsWith("http")) return u;
        } catch (_) {}
        try {
          const u = e?.data?.track?.album?.images?.[0]?.url;
          if (typeof u === "string" && u.startsWith("http")) return u;
        } catch (_) {}
        return null;
      };

      const parseRgbTriplet = (s) => {
        try {
          const parts = String(s || "").trim().split(",").map((x) => Number(String(x).trim()));
          if (parts.length < 3) return null;
          const r = Math.max(0, Math.min(255, Math.round(parts[0] || 0)));
          const g = Math.max(0, Math.min(255, Math.round(parts[1] || 0)));
          const b = Math.max(0, Math.min(255, Math.round(parts[2] || 0)));
          return [r, g, b];
        } catch (_) {
          return null;
        }
      };

      const getCssRgbVar = (name, fallback) => {
        try {
          const v = getComputedStyle(document.documentElement).getPropertyValue(name);
          return parseRgbTriplet(v) || fallback;
        } catch (_) {
          return fallback;
        }
      };

      const rgbToHsl = (r, g, b) => {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        let s = 0;
        const l = (max + min) / 2;
        const d = max - min;
        if (d !== 0) {
          s = d / (1 - Math.abs(2 * l - 1));
          switch (max) {
            case r: h = ((g - b) / d) % 6; break;
            case g: h = (b - r) / d + 2; break;
            default: h = (r - g) / d + 4; break;
          }
          h *= 60;
          if (h < 0) h += 360;
        }
        return { h, s, l };
      };

      const mixRgb = (a, b, t) => {
        const tt = Math.max(0, Math.min(1, Number(t) || 0));
        return [
          Math.round(a[0] * (1 - tt) + b[0] * tt),
          Math.round(a[1] * (1 - tt) + b[1] * tt),
          Math.round(a[2] * (1 - tt) + b[2] * tt),
        ];
      };

      const clampRgb = (rgb) => [
        Math.max(0, Math.min(255, rgb[0] | 0)),
        Math.max(0, Math.min(255, rgb[1] | 0)),
        Math.max(0, Math.min(255, rgb[2] | 0)),
      ];

      const artworkThemeCache = new Map();
      const extractThemeFromArtworkUrl = (artUrl) => {
        const key = String(artUrl || "").trim();
        if (!key) return Promise.resolve(null);
        if (artworkThemeCache.has(key)) return Promise.resolve(artworkThemeCache.get(key));

        return new Promise((resolve) => {
          try {
            const img = new Image();
            try { img.crossOrigin = "anonymous"; } catch (_) {}
            try { img.referrerPolicy = "no-referrer"; } catch (_) {}

            const done = (res) => {
              try { artworkThemeCache.set(key, res); } catch (_) {}
              resolve(res);
            };

            img.onload = () => {
              try {
                const w = 40;
                const h = 40;
                const canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (!ctx) return done(null);
                ctx.drawImage(img, 0, 0, w, h);
                const data = ctx.getImageData(0, 0, w, h).data;

                let sumR = 0, sumG = 0, sumB = 0, count = 0;
                let best = null;
                let bestScore = -1;

                // Sample every other pixel to keep this cheap.
                for (let i = 0; i < data.length; i += 8) {
                  const r = data[i];
                  const g = data[i + 1];
                  const b = data[i + 2];
                  const a = data[i + 3];
                  if (a < 160) continue;

                  sumR += r; sumG += g; sumB += b; count++;

                  const hsl = rgbToHsl(r, g, b);
                  // Prefer saturated mid-bright colors.
                  const score = (hsl.s || 0) * (0.35 + (hsl.l || 0));
                  if (score > bestScore) {
                    bestScore = score;
                    best = [r, g, b];
                  }
                }

                if (!count) return done(null);
                const avg = [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)];
                const vib = best || avg;

                const base = getCssRgbVar("--card2-rgb", [40, 38, 38]);
                // Blend towards base so it stays within the site's dark theme.
                const c1 = clampRgb(mixRgb(avg, base, 0.58));
                const c2 = clampRgb(mixRgb(vib, base, 0.66));
                done({ c1, c2 });
              } catch (_) {
                done(null);
              }
            };

            img.onerror = () => done(null);
            img.src = key;
            setTimeout(() => done(null), 2500);
          } catch (_) {
            resolve(null);
          }
        });
      };

      let lastArtworkUrl = null;
      const oEmbedCache = new Map();
      const fetchOEmbedArtwork = async (trackUrl) => {
        try {
          const url = String(trackUrl || "").trim();
          if (!url) return null;
          if (oEmbedCache.has(url)) return oEmbedCache.get(url);
          const oUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`;
          const r = await fetch(oUrl, { cache: "force-cache" }).catch(() => null);
          if (!r?.ok) {
            oEmbedCache.set(url, null);
            return null;
          }
          const j = await r.json().catch(() => null);
          const art = String(j?.thumbnail_url || "").trim();
          const ok = art && art.startsWith("http") ? art : null;
          oEmbedCache.set(url, ok);
          return ok;
        } catch (_) {
          return null;
        }
      };

      const applyArtworkTheme = (artUrl) => {
        try {
          const url = String(artUrl || "").trim();
          if (!url || url === lastArtworkUrl) return;
          lastArtworkUrl = url;

          const root = document.getElementById("ib-spotify-player");
          const inner = root?.querySelector?.(".ib-spotify-player__inner") || null;
          const cover = document.getElementById("ib-spotify-cover");
          if (cover) {
            try { cover.src = url; } catch (_) {}
          }

          try {
            if (root) root.classList.add("ib-spotify-has-art");
            if (inner) {
              const safeUrl = url.replace(/"/g, "%22");
              inner.style.setProperty("--ib-spotify-art", `url(\"${safeUrl}\")`);
            }
          } catch (_) {}

          extractThemeFromArtworkUrl(url).then((res) => {
            try {
              if (!root || !inner || !res?.c1 || !res?.c2) return;
              inner.style.setProperty("--ib-spotify-c1", `${res.c1[0]},${res.c1[1]},${res.c1[2]}`);
              inner.style.setProperty("--ib-spotify-c2", `${res.c2[0]},${res.c2[1]},${res.c2[2]}`);
              root.classList.add("ib-spotify-has-theme");
            } catch (_) {}
          });
        } catch (_) {}
      };

      const trackUrlFromUri = (uri) => {
        try {
          const s = String(uri || "").trim();
          if (s.startsWith("spotify:track:")) {
            const id = s.split(":")[2];
            return id ? `https://open.spotify.com/track/${id}` : null;
          }
          const m = s.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
          if (m?.[1]) return `https://open.spotify.com/track/${m[1]}`;
          return null;
        } catch (_) {
          return null;
        }
      };

      const HISTORY_KEY = "ib_spotify_history";
      const HISTORY_POS_KEY = "ib_spotify_history_pos";
      const loadHistory = () => loadJsonArrayFromSession(HISTORY_KEY).filter(Boolean);
      const saveHistory = (arr) => saveJsonArrayToSession(HISTORY_KEY, (Array.isArray(arr) ? arr : []).filter(Boolean));
      const getHistoryPos = () => {
        try { return Math.max(0, Number(sessionStorage.getItem(HISTORY_POS_KEY) || 0) || 0); } catch (_) { return 0; }
      };
      const setHistoryPos = (pos) => {
        try { sessionStorage.setItem(HISTORY_POS_KEY, String(Math.max(0, Number(pos) || 0))); } catch (_) {}
      };
      const recordHistoryUri = (uri) => {
        try {
          const u = String(uri || "").trim();
          if (!u.startsWith("spotify:track:")) return;
          const hist = loadHistory();
          if (hist[0] === u) {
            setHistoryPos(0);
            return;
          }
          const next = [u, ...hist.filter((x) => x !== u)].slice(0, 50);
          saveHistory(next);
          setHistoryPos(0);
        } catch (_) {}
      };

      if (!document.getElementById("ib-spotify-player")) {
        const wrap = document.createElement("div");
        wrap.id = "ib-spotify-player";
        wrap.className = "ib-spotify-player";
        wrap.style.display = "none";
        wrap.innerHTML = `
          <div class="ib-spotify-player__row">
            <div class="ib-spotify-player__cover" aria-hidden="true">
              <img id="ib-spotify-cover" alt="" decoding="async" />
            </div>
            <div class="ib-spotify-player__controls" aria-label="Spotify controls">
              <button id="ib-spotify-prev-mini" class="ib-spotify-player__btn" type="button" aria-label="Previous track">‹</button>
              <button id="ib-spotify-next-mini" class="ib-spotify-player__btn" type="button" aria-label="Next track">›</button>
            </div>
            <div class="ib-spotify-player__inner" role="region" aria-label="Spotify">
              <div id="ib-spotify-embed" aria-label="Spotify player"></div>
            </div>
          </div>
        `;
        document.body.appendChild(wrap);
      }

      // Wire up our minimal prev/next buttons (best-effort).
      try {
        const prevBtn = document.getElementById("ib-spotify-prev-mini");
        const nextBtn = document.getElementById("ib-spotify-next-mini");
        if (prevBtn && !prevBtn.dataset.bound) {
          prevBtn.dataset.bound = "1";
          prevBtn.addEventListener("click", () => {
            try { window.IBSpotifyPlayer?.prev?.({ autoplay: true }); } catch (_) {}
          });
        }
        if (nextBtn && !nextBtn.dataset.bound) {
          nextBtn.dataset.bound = "1";
          nextBtn.addEventListener("click", () => {
            try { window.IBSpotifyPlayer?.nextRandom?.({ autoplay: true, userInitiated: true }); } catch (_) {}
          });
        }
      } catch (_) {}

      // Ensure any Spotify iframe (fallback or controller) is hardened.
      try { wireSpotifyIframeHardening(); } catch (_) {}

      // Clean up any leftover external-next button from older builds.
      try {
        const btn = document.getElementById("ib-spotify-next");
        if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
      } catch (_) {}

      // Place the player inside the header Spotify bar (in normal flow).
      placeSpotifyPlayerInHeader();
      updateTopbarHeightVar();
      updatePlayerHeightVar();

      const toEmbedUrl = (url) => {
        const s = String(url || "").trim();
        const withDarkTheme = (embedUrl) => {
          try {
            const u = new URL(String(embedUrl), "https://open.spotify.com");
            // Spotify embed supports theme=0 (dark)
            u.searchParams.set("theme", "0");
            return u.toString();
          } catch (_) {
            // Fallback: append if it looks like a normal URL
            const x = String(embedUrl || "");
            if (!x) return x;
            return x.includes("?") ? (x + "&theme=0") : (x + "?theme=0");
          }
        };

        let m = s.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
        if (m?.[1]) return withDarkTheme(`https://open.spotify.com/embed/track/${m[1]}`);
        m = s.match(/open\.spotify\.com\/playlist\/([A-Za-z0-9]+)/);
        if (m?.[1]) return withDarkTheme(`https://open.spotify.com/embed/playlist/${m[1]}`);
        m = s.match(/open\.spotify\.com\/embed\/(track|playlist)\/([A-Za-z0-9]+)/);
        if (m?.[1] && m?.[2]) return withDarkTheme(`https://open.spotify.com/embed/${m[1]}/${m[2]}`);
        return null;
      };

      const normalizeTrackUrlOrUri = (v) => {
        if (!v) return null;
        const s = String(v).trim();
        if (!s) return null;
        if (s.startsWith("spotify:track:")) {
          const id = s.split(":")[2];
          return id ? `https://open.spotify.com/track/${id}` : null;
        }
        const m = s.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
        if (m?.[1]) return `https://open.spotify.com/track/${m[1]}`;
        return null;
      };

      const pickRandom = (arr) => {
        if (!Array.isArray(arr) || arr.length === 0) return null;
        const idx = Math.floor(Math.random() * arr.length);
        return arr[idx];
      };

      const secureRandomInt = (maxExclusive) => {
        try {
          const max = Number(maxExclusive) || 0;
          if (max <= 1) return 0;
          const c = window.crypto;
          if (!c?.getRandomValues) return Math.floor(Math.random() * max);

          // Rejection sampling to avoid modulo bias
          const buf = new Uint32Array(1);
          const limit = Math.floor(0x100000000 / max) * max;
          let x = 0;
          do {
            c.getRandomValues(buf);
            x = buf[0] >>> 0;
          } while (x >= limit);
          return x % max;
        } catch (_) {
          return Math.floor(Math.random() * (Number(maxExclusive) || 1));
        }
      };

      const shuffleInPlace = (arr) => {
        if (!Array.isArray(arr) || arr.length < 2) return arr;
        for (let i = arr.length - 1; i > 0; i--) {
          const j = secureRandomInt(i + 1);
          const tmp = arr[i];
          arr[i] = arr[j];
          arr[j] = tmp;
        }
        return arr;
      };

      const loadJsonArrayFromSession = (key) => {
        try {
          const raw = String(sessionStorage.getItem(key) || "").trim();
          if (!raw) return [];
          const j = JSON.parse(raw);
          return Array.isArray(j) ? j : [];
        } catch (_) {
          return [];
        }
      };

      const saveJsonArrayToSession = (key, arr) => {
        try {
          if (!Array.isArray(arr)) return;
          sessionStorage.setItem(key, JSON.stringify(arr));
        } catch (_) {}
      };

      const nextFromShuffleDeck = (allUrls) => {
        try {
          if (!Array.isArray(allUrls) || allUrls.length === 0) return null;

          const avoidId = getCurrentTrackId();
          const recentKey = "ib_spotify_recent";
          const queueKey = "ib_spotify_queue";
          const maxRecent = 20;

          let queue = loadJsonArrayFromSession(queueKey).filter(Boolean);
          let recent = loadJsonArrayFromSession(recentKey).filter(Boolean);

          const refill = () => {
            queue = allUrls.slice();
            shuffleInPlace(queue);
          };

          if (queue.length === 0) refill();

          // Try a few candidates to avoid immediate repeats and recent history
          for (let i = 0; i < 12; i++) {
            if (queue.length === 0) refill();
            const candidate = queue.pop();
            const m = String(candidate || "").match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
            const id = m?.[1] || null;
            if (avoidId && id && id === avoidId) continue;
            if (recent.includes(candidate)) continue;

            recent.unshift(candidate);
            if (recent.length > maxRecent) recent.length = maxRecent;
            saveJsonArrayToSession(recentKey, recent);
            saveJsonArrayToSession(queueKey, queue);
            return candidate;
          }

          // Fallback: take whatever is next
          if (queue.length === 0) refill();
          const picked = queue.pop() || pickDifferentRandom(allUrls, avoidId) || pickRandom(allUrls);
          if (picked) {
            recent.unshift(picked);
            if (recent.length > maxRecent) recent.length = maxRecent;
            saveJsonArrayToSession(recentKey, recent);
            saveJsonArrayToSession(queueKey, queue);
          }
          return picked;
        } catch (_) {
          return pickDifferentRandom(allUrls, getCurrentTrackId());
        }
      };

      const getCurrentTrackId = () => {
        try {
          const embed = String(sessionStorage.getItem("ib_spotify_embed_src") || "").trim();
          let m = embed.match(/open\.spotify\.com\/embed\/track\/([A-Za-z0-9]+)/);
          if (m?.[1]) return m[1];
          m = embed.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
          if (m?.[1]) return m[1];
          return null;
        } catch (_) {
          return null;
        }
      };

      const pickDifferentRandom = (arr, avoidTrackId) => {
        if (!Array.isArray(arr) || arr.length === 0) return null;
        if (!avoidTrackId) return pickRandom(arr);
        for (let i = 0; i < 8; i++) {
          const candidate = pickRandom(arr);
          const m = String(candidate || "").match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
          const id = m?.[1] || null;
          if (!id || id !== avoidTrackId) return candidate;
        }
        return pickRandom(arr);
      };

      const loadTrackUrls = async () => {
        const r = await fetch(`/assets/spotify-tracks.json?ts=${Date.now()}`, { cache: "no-store" });
        if (!r.ok) return [];
        const j = await r.json();
        const tracks = Array.isArray(j) ? j : j?.tracks;
        if (!Array.isArray(tracks)) return [];
        return tracks.map(normalizeTrackUrlOrUri).filter(Boolean);
      };

      const ensureTrackUrls = async () => {
        if (Array.isArray(cachedTrackUrls) && cachedTrackUrls.length) return cachedTrackUrls;
        if (!cachedTrackUrlsPromise) {
          cachedTrackUrlsPromise = (async () => {
            try {
              const urls = await loadTrackUrls();
              cachedTrackUrls = Array.isArray(urls) ? urls : [];
              return cachedTrackUrls;
            } catch (_) {
              cachedTrackUrls = [];
              return cachedTrackUrls;
            } finally {
              cachedTrackUrlsPromise = null;
            }
          })();
        }
        return cachedTrackUrlsPromise;
      };

      const getEls = () => {
        const root = document.getElementById("ib-spotify-player");
        const embedHost = document.getElementById("ib-spotify-embed");
        return { root, embedHost };
      };

      const forceSpotifyEmbedsDark = () => {
        try {
          // If we're running the Spotify iframe controller, do not mutate iframe.src
          // as it may break the controller's postMessage channel.
          if (embedController) return;
          const host = document.getElementById("ib-spotify-embed");
          if (!host) return;
          const iframes = host.querySelectorAll("iframe");
          if (!iframes || !iframes.length) return;

          for (const iframe of iframes) {
            try {
              const src = String(iframe.getAttribute("src") || iframe.src || "").trim();
              if (!src) continue;
              if (!src.includes("open.spotify.com")) continue;

              const u = new URL(src, "https://open.spotify.com");
              // Spotify embed supports theme=0 (dark), theme=1 (light)
              const cur = String(u.searchParams.get("theme") || "").trim();
              if (cur === "0") continue;
              u.searchParams.set("theme", "0");
              const next = u.toString();
              if (next !== src) iframe.setAttribute("src", next);
            } catch (_) {}
          }
        } catch (_) {}
      };

      const toSpotifyUri = (urlOrUri) => {
        const s = String(urlOrUri || "").trim();
        if (!s) return null;
        if (s.startsWith("spotify:track:") || s.startsWith("spotify:playlist:")) return s;
        let m = s.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
        if (m?.[1]) return `spotify:track:${m[1]}`;
        m = s.match(/open\.spotify\.com\/playlist\/([A-Za-z0-9]+)/);
        if (m?.[1]) return `spotify:playlist:${m[1]}`;
        m = s.match(/open\.spotify\.com\/embed\/(track|playlist)\/([A-Za-z0-9]+)/);
        if (m?.[1] && m?.[2]) return `spotify:${m[1]}:${m[2]}`;
        return null;
      };

      const showFallbackIframe = (urlOrUri) => {
        const embed = toEmbedUrl(urlOrUri);
        if (!embed) return false;
        const { root, embedHost } = getEls();
        if (!root || !embedHost) return false;

        // Playlist embeds use a taller layout than track embeds.
        const desiredHeight = embed.includes("/embed/playlist/") ? PLAYLIST_HEIGHT_PX : getPlayerHeightPx();
        try { root.style.setProperty("--ib-spotify-iframe-h", `${desiredHeight}px`); } catch (_) {}

        const prev = String(embedHost.dataset.src || "").trim();
        if (prev !== embed) {
          embedHost.innerHTML = `<iframe title="Spotify" sandbox="${SPOTIFY_IFRAME_SANDBOX}" referrerpolicy="no-referrer" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" src="${embed}"></iframe>`;
          embedHost.dataset.src = embed;
          try { forceSpotifyEmbedsDark(); } catch (_) {}
          try { setTimeout(() => { try { forceSpotifyEmbedsDark(); } catch (_) {} }, 120); } catch (_) {}
        }
        root.style.display = "";
        placeSpotifyPlayerInHeader();
        updateTopbarHeightVar();
        updatePlayerHeightVar();
        try { sessionStorage.setItem("ib_spotify_embed_src", embed); } catch (_) {}

        // Visuals: best-effort cover/theme via oEmbed for track embeds.
        try {
          const uri = toSpotifyUri(urlOrUri);
          const tu = trackUrlFromUri(uri);
          if (tu) {
            fetchOEmbedArtwork(tu).then((u) => { if (u) applyArtworkTheme(u); });
          }
        } catch (_) {}

        // Analytics: fallback iframe shown (cannot reliably detect play/pause there).
        if (gaThrottle("spotify_fallback_show", 1500)) {
          try {
            const uri = toSpotifyUri(urlOrUri);
            const ct = contentTypeFromUri(uri);
            const track_id = trackIdFromSpotifyUri(uri);
            gaEvent("spotify_player_impression", {
              player_mode: "iframe",
              content_type: ct,
              track_id: track_id || undefined,
            });
          } catch (_) {}
        }

        // Track embed src changes to measure "content switched" even in iframe fallback.
        try {
          if (embed && embed !== gaLastEmbedSrc && gaThrottle("spotify_iframe_src_change", 1200)) {
            gaLastEmbedSrc = embed;
            gaEvent("spotify_player_track_change", {
              player_mode: "iframe",
              embed_src: embed,
            });
          }
        } catch (_) {}
        return true;
      };

      const loadIframeApiOnce = () => {
        try {
          if (iframeApi) return Promise.resolve(iframeApi);
          if (window.__IB_SPOTIFY_IFRAME_API_PROMISE) return window.__IB_SPOTIFY_IFRAME_API_PROMISE;

          window.__IB_SPOTIFY_IFRAME_API_PROMISE = new Promise((resolve) => {
            const existing = document.getElementById("spotify-iframeapi-init");
            if (!existing) {
              const s = document.createElement("script");
              s.id = "spotify-iframeapi-init";
              s.async = true;
              s.src = "https://open.spotify.com/embed/iframe-api/v1";
              document.head.appendChild(s);
            }

            const prev = window.onSpotifyIframeApiReady;
            window.onSpotifyIframeApiReady = (apiObj) => {
              try { if (typeof prev === "function") prev(apiObj); } catch (_) {}
              iframeApi = apiObj;
              resolve(apiObj);
            };

            // Fallback: if the API never calls ready, resolve null after a bit.
            setTimeout(() => resolve(null), 5000);
          });

          return window.__IB_SPOTIFY_IFRAME_API_PROMISE;
        } catch (_) {
          return Promise.resolve(null);
        }
      };

      const ensureController = async (initialUri) => {
        const apiObj = await loadIframeApiOnce();
        if (!apiObj) return null;
        if (embedController) return embedController;

        const { embedHost } = getEls();
        if (!embedHost) return null;

        // Clear any fallback iframe.
        try { embedHost.innerHTML = ""; } catch (_) {}

        return new Promise((resolve) => {
          try {
            const playerHeight = getPlayerHeightPx();
            try {
              const { root } = getEls();
              if (root) root.style.setProperty("--ib-spotify-iframe-h", `${playerHeight}px`);
            } catch (_) {}

            apiObj.createController(
              embedHost,
              {
                uri: initialUri,
                width: "100%",
                height: playerHeight,
                theme: 0,
              },
              (controller) => {
                embedController = controller;

                try {
                  controller.addListener("playback_update", (e) => {
                    try {
                      const now = Date.now();
                      if (!autoAdvanceArmed) return;
                      if (now < autoAdvanceLockUntil) return;
                      const d = Number(e?.data?.duration || 0);
                      const p = Number(e?.data?.position || 0);
                      const isPaused = Boolean(e?.data?.isPaused);
                      const isBuffering = Boolean(e?.data?.isBuffering);
                      if (!d || isBuffering) return;

                      // Track state for pause/end detection.
                      const prevPaused = lastPlaybackIsPaused;
                      const prevPos = Number(lastPlaybackPos || 0);
                      lastPlaybackIsPaused = isPaused;
                      lastPlaybackPos = p;

                      // Consider track ended if we are at the end and paused.
                      // NOTE: We intentionally avoid auto-advancing on normal user pauses.
                      // Heuristic: only advance when the pause happens at (very) end and we were playing just before.
                      const nearEnd = p >= Math.max(0, d - 350);
                      const pausedTransition = (prevPaused === false || prevPaused === null) && isPaused;
                      const progressed = p >= prevPos;
                      if (pausedTransition && nearEnd && progressed) {
                        autoAdvanceLockUntil = now + 4000;
                        window.IBSpotifyPlayer?.nextRandom?.({ autoplay: true, userInitiated: false }).catch(() => {});
                      }
                    } catch (_) {}

                    // Visuals: update cover + background theme (best-effort)
                    try {
                      const art = inferArtworkUrlFromPlaybackEvent(e);
                      if (art) {
                        applyArtworkTheme(art);
                      } else {
                        const trackUri = inferTrackUriFromPlaybackEvent(e);
                        const tu = trackUrlFromUri(trackUri);
                        if (tu) {
                          fetchOEmbedArtwork(tu).then((u) => { if (u) applyArtworkTheme(u); });
                        }
                      }
                    } catch (_) {}

                    // Analytics: play/pause + track changes (throttled + transition-based)
                    try {
                      if (isBuffering) return;
                      const trackUri = inferTrackUriFromPlaybackEvent(e);
                      if (trackUri && trackUri !== gaLastTrackUri && gaThrottle("spotify_track_change", 900)) {
                        gaLastTrackUri = trackUri;
                        gaEvent("spotify_player_track_change", {
                          player_mode: "controller",
                          content_type: contentTypeFromUri(trackUri),
                          track_id: trackIdFromSpotifyUri(trackUri) || undefined,
                        });
                      }

                      if (gaLastPaused === null) {
                        gaLastPaused = isPaused;
                      } else if (gaLastPaused !== isPaused && gaThrottle("spotify_play_pause", 700)) {
                        gaLastPaused = isPaused;
                        gaEvent(isPaused ? "spotify_player_pause" : "spotify_player_play", {
                          player_mode: "controller",
                          content_type: contentTypeFromUri(trackUri),
                          track_id: trackIdFromSpotifyUri(trackUri) || undefined,
                        });

                        // Count a "use" when we observe the first play.
                        if (!isPaused) {
                          markSpotifyUsedOnce("play", {
                            player_mode: "controller",
                            content_type: contentTypeFromUri(trackUri),
                            track_id: trackIdFromSpotifyUri(trackUri) || undefined,
                          });
                        }
                      }
                    } catch (_) {}
                  });
                } catch (_) {}

                // Analytics: controller ready
                try {
                  if (gaThrottle("spotify_controller_ready", 2000)) {
                    gaEvent("spotify_player_ready", { player_mode: "controller" });
                  }
                } catch (_) {}

                resolve(controller);
              },
            );
          } catch (_) {
            resolve(null);
          }
        });
      };

      const show = (urlOrUri, { autoplay = false, recordHistory = true } = {}) => {
        const uri = toSpotifyUri(urlOrUri);
        if (!uri) return false;

        try {
          if (recordHistory) recordHistoryUri(uri);
        } catch (_) {}

        // Persist intended content (best-effort)
        try {
          if (uri.startsWith("spotify:track:")) {
            const id = uri.split(":")[2];
            if (id) sessionStorage.setItem("ib_spotify_uri", uri);
          } else {
            sessionStorage.setItem("ib_spotify_uri", uri);
          }
        } catch (_) {}

        // Fast path: if we already have a controller.
        if (embedController) {
          try {
            embedController.loadUri(uri);
            if (autoplay) {
              try { embedController.play(); } catch (_) {}
            }

            // Visuals fallback: use oEmbed to fetch artwork for track URIs.
            try {
              const tu = trackUrlFromUri(uri);
              if (tu) {
                fetchOEmbedArtwork(tu).then((u) => { if (u) applyArtworkTheme(u); });
              }
            } catch (_) {}

            const { root } = getEls();
            if (root) root.style.display = "";
            placeSpotifyPlayerInHeader();
            updateTopbarHeightVar();
            updatePlayerHeightVar();

            // Analytics: impression/content switch (controller mode)
            try {
              if (gaThrottle("spotify_show_controller", 900)) {
                gaEvent("spotify_player_impression", {
                  player_mode: "controller",
                  content_type: contentTypeFromUri(uri),
                  track_id: trackIdFromSpotifyUri(uri) || undefined,
                });
              }
            } catch (_) {}
            return true;
          } catch (_) {}
        }

        // Otherwise: fallback iframe (still allows manual play)
        return showFallbackIframe(urlOrUri);
      };

      const restore = () => {
        try {
          const embed = String(sessionStorage.getItem("ib_spotify_embed_src") || "").trim();
          const uri = String(sessionStorage.getItem("ib_spotify_uri") || "").trim();

          const wantedUri = uri || toSpotifyUri(embed);
          if (!wantedUri && !embed) return false;

          const { root } = getEls();
          if (!root) return false;
          root.style.display = "";
          placeSpotifyPlayerInHeader();
          updateTopbarHeightVar();
          updatePlayerHeightVar();

          // Try controller restore first; fall back to iframe restore.
          (async () => {
            try {
              const c = await ensureController(wantedUri || "spotify:playlist:7h1c4DGKumkFVXH2N8eMFu");
              if (c && wantedUri) {
                c.loadUri(wantedUri);
                return;
              }
            } catch (_) {}

            // If we only have a playlist embed, prefer a random track fallback.
            // Playlist embeds often use a different (sometimes lighter) UI that can look
            // like "white corners" next to our extra Next button.
            try {
              const isPlaylistEmbed = /open\.spotify\.com\/embed\/playlist\//.test(embed) || /open\.spotify\.com\/playlist\//.test(embed);
              if (embed && isPlaylistEmbed) {
                const urls = await ensureTrackUrls();
                const picked = pickRandom(urls);
                if (picked) {
                  showFallbackIframe(picked);
                  return;
                }
                // If we can't load tracks, show the playlist anyway rather than leaving a blank player.
                showFallbackIframe(embed);
                return;
              }
            } catch (_) {}

            if (embed) showFallbackIframe(embed);
          })();

          return true;
        } catch (_) {
          return false;
        }
      };

      const nextRandom = async ({ autoplay = true, userInitiated = false } = {}) => {
        try {
          const urls = await ensureTrackUrls();
          const picked = nextFromShuffleDeck(urls);
          if (!picked) return false;

          // Analytics: user clicked next (or auto-advanced)
          try {
            const reason = userInitiated ? "user" : "autoplay";
            if (gaThrottle("spotify_next", 500)) {
              const id = String(picked).match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/)?.[1] || null;
              gaEvent("spotify_player_next", {
                reason,
                track_id: id || undefined,
              });
            }

            // Count a "use" for the first explicit user Next interaction.
            if (userInitiated) {
              markSpotifyUsedOnce("next", { player_mode: embedController ? "controller" : "iframe" });
            }
          } catch (_) {}

          const ok = show(picked, { autoplay });
          return ok;
        } catch (_) {
          return false;
        }
      };

      const prev = async ({ autoplay = true } = {}) => {
        try {
          const hist = loadHistory();
          const pos = getHistoryPos();
          const nextPos = pos + 1;
          if (!hist || nextPos >= hist.length) return false;
          const uri = hist[nextPos];
          setHistoryPos(nextPos);
          return show(uri, { autoplay, recordHistory: false });
        } catch (_) {
          return false;
        }
      };

      window.IBSpotifyPlayer = { show, restore, nextRandom, prev };

      // Privacy: defer third-party Spotify initialization until explicit media consent.
      if (window.IBConsent && !window.IBConsent.mediaAllowed()) {
        const panel = document.getElementById("ib-spotify-embed");
        if (panel) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "btn small";
          button.textContent = document.documentElement.lang === "en" ? "Enable Spotify" : "Aktivera Spotify";
          button.addEventListener("click", () => window.IBConsent.allowMedia());
          panel.replaceChildren(button);
        }
        return;
      }
      const didRestore = restore();
      if (!didRestore) {
        // Default: prefer page-provided meta, else show something sensible so the
        // player doesn't remain hidden in fresh sessions.
        (async () => {
          try {
            const def = document.querySelector('meta[name="ib-spotify-default"]')?.getAttribute("content")?.trim();
            if (!def) {
              // Try a random track from the exported library list.
              try {
                const urls = await ensureTrackUrls();
                const picked = pickRandom(urls);
                if (picked) {
                  show(picked, { autoplay: false });
                  return;
                }
              } catch (_) {}

              // Last resort: a stable playlist controller (or iframe fallback).
              try {
                const playlistUri = "spotify:playlist:7h1c4DGKumkFVXH2N8eMFu";
                const c = await ensureController(playlistUri);
                if (c) {
                  show(playlistUri, { autoplay: false });
                  return;
                }
              } catch (_) {}

              try {
                showFallbackIframe("spotify:playlist:7h1c4DGKumkFVXH2N8eMFu");
              } catch (_) {}
              return;
            }

            // Prefer a random track from the playlist (minimal player), fallback to the playlist embed.
            const isPlaylist = /open\.spotify\.com\/playlist\/[A-Za-z0-9]+/.test(def);
            if (isPlaylist) {
              // Prefer controller for playlists (compact UI). If controller isn't available,
              // fall back to a random track embed rather than a playlist embed.
              try {
                const playlistUri = toSpotifyUri(def) || "spotify:playlist:7h1c4DGKumkFVXH2N8eMFu";
                const c = await ensureController(playlistUri);
                if (c) {
                  if (show(def, { autoplay: false })) return;
                }
              } catch (_) {}

              try {
                const urls = await ensureTrackUrls();
                const picked = pickRandom(urls);
                if (picked) {
                  if (show(picked, { autoplay: false })) return;
                }
              } catch (_) {}

              // Last resort: show the playlist embed rather than leaving the player hidden.
              try {
                showFallbackIframe(def);
              } catch (_) {}
              return;
            }

            show(def, { autoplay: false });
          } catch (_) {
            try {
              const def = document.querySelector('meta[name="ib-spotify-default"]')?.getAttribute("content")?.trim();
              if (def) show(def, { autoplay: false });
            } catch (_) {}
          }
        })();
      }

      // Create controller in the background (best effort) so the Next button can autoplay.
      (async () => {
        try {
          const savedUri = String(sessionStorage.getItem("ib_spotify_uri") || "").trim();
          const initial = savedUri || "spotify:playlist:7h1c4DGKumkFVXH2N8eMFu";
          await ensureController(initial);
        } catch (_) {}
      })();

      // Global resize handler already maintains --ib-topbar-h and --ib-player-h.
    } catch (_) {}
  }

  // Optional: open links in a centered popup window.
  // Usage: <a href="..." data-popup="1240,820">Open</a>
  document.addEventListener("click", (e) => {
    const link = e.target?.closest?.("a[data-popup]");
    if (!link) return;

    const href = link.getAttribute("href");
    if (!href) return;

    const raw = (link.dataset.popup || "").trim();
    const m = raw.match(/(\d+)\s*[x,]\s*(\d+)/i);
    const width = m ? Math.max(320, parseInt(m[1], 10)) : 1200;
    const height = m ? Math.max(240, parseInt(m[2], 10)) : 800;

    const screenLeft = window.screenX ?? window.screenLeft ?? 0;
    const screenTop = window.screenY ?? window.screenTop ?? 0;
    const outerWidth = window.outerWidth ?? document.documentElement.clientWidth;
    const outerHeight = window.outerHeight ?? document.documentElement.clientHeight;
    const left = Math.round(screenLeft + Math.max(0, (outerWidth - width) / 2));
    const top = Math.round(screenTop + Math.max(0, (outerHeight - height) / 2));

    const features = `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;

    // Analytics: record popup clicks (even if the popup gets blocked).
    // This lets GA4 report click intent separately from pageviews.
    try {
      if (typeof window.gtag === "function") {
        const url = new URL(href, window.location.origin);
        const pathLower = (url.pathname || "").toLowerCase();
        const popupName = pathLower.includes("gearbox_visualiser.html")
          ? "gearbox_visualiser"
          : (pathLower.includes("fu-bookkeeping.html") ? "fu_bookkeeping" : (url.pathname.split("/").filter(Boolean).slice(-1)[0] || "popup"));

        const eventName = (popupName === "gearbox_visualiser")
          ? "gearbox_visualiser_click"
          : (popupName === "fu_bookkeeping" ? "fu_bookkeeping_click" : "popup_click");

        window.gtag("event", eventName, {
          transport_type: "beacon",
          popup_name: popupName,
          popup_url: url.pathname + url.search,
          popup_width: width,
          popup_height: height,
          link_text: (link.textContent || "").trim().slice(0, 80),
          page_path: window.location.pathname,
        });
      }
    } catch (_) {}

    const win = window.open(href, "ib_popup", features);
    if (win) {
      e.preventDefault();
      try { win.focus(); } catch (_) {}
    }
  }, { capture: true });

  // Optional: mailto-based feedback forms (no backend)
  // Usage: <form data-ib-feedback="..." data-ib-to="..." data-ib-subject="..."> ... </form>
  document.addEventListener("submit", (e) => {
    const form = e.target?.closest?.("form[data-ib-feedback]");
    if (!form) return;

    const to = (form.dataset.ibTo || "").trim();
    const subject = (form.dataset.ibSubject || (form.dataset.ibFeedback || "Feedback")).trim();
    if (!to) return; // let the browser handle it if misconfigured

    const name = (form.querySelector('input[name="name"]')?.value || "").trim();
    const email = (form.querySelector('input[name="email"]')?.value || "").trim();
    const message = (form.querySelector('textarea[name="message"]')?.value || "").trim();
    if (!message) return;

    e.preventDefault();

    const lines = [];
    lines.push(`Page: ${window.location.href}`);
    if (name) lines.push(`Name: ${name}`);
    if (email) lines.push(`Email: ${email}`);
    lines.push("");
    lines.push(message);

    const body = lines.join("\n");
    const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailto;
  }, { capture: true });

  // Optional: keep year updated if footer uses #y
  const refreshYear = () => {
    const y = document.getElementById("y");
    if (y) y.textContent = new Date().getFullYear();
  };
  refreshYear();

  // Minimal PJAX navigation for main-site pages, so the Spotify iframe can keep playing.
  // Notes:
  // - Only same-origin links.
  // - Never runs on /assets/* or fu-bookkeeping.
  // - Does not attempt to execute scripts from destination pages.
  if (!shouldNoopApp()) {
    const normPath = (p) => {
      try {
        const s = String(p || "");
        if (s.endsWith("/")) return s;
        const last = s.split("/").filter(Boolean).slice(-1)[0] || "";
        return last.includes(".") ? s : (s + "/");
      } catch (_) {
        return String(p || "");
      }
    };

    const isShopPathname = (pathname) => {
      try {
        const p = lower(normPath(pathname || ""));
        const shopPath = p.replace(/^\/en\//, "/");
        return shopPath === "/shop/" || shopPath === "/shop" || shopPath.startsWith("/shop/");
      } catch (_) {
        return false;
      }
    };

    const ensureStylesheet = (href) => {
      try {
        const h = String(href || "").trim();
        if (!h) return;
        const targetPath = new URL(h, window.location.origin).pathname;
        const existing = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
          .some((l) => {
            const raw = l.getAttribute("href");
            if (!raw) return false;
            try { return new URL(raw, window.location.href).pathname === targetPath; }
            catch (_) { return false; }
          });
        if (existing) return;
        const link = document.createElement("link");
        link.setAttribute("rel", "stylesheet");
        link.setAttribute("href", h);
        document.head.appendChild(link);
      } catch (_) {}
    };

    const loadScriptOnce = (src) => {
      return new Promise((resolve, reject) => {
        try {
          const s = String(src || "").trim();
          if (!s) return resolve();
          const targetPath = new URL(s, window.location.origin).pathname;
          const already = Array.from(document.querySelectorAll("script[src]"))
            .some((sc) => {
              const raw = sc.getAttribute("src");
              if (!raw) return false;
              try { return new URL(raw, window.location.href).pathname === targetPath; }
              catch (_) { return false; }
            });
          if (already) return resolve();
          const existing = document.querySelector(`script[data-ib-src="${s}"]`);
          if (existing) return resolve();
          const el = document.createElement("script");
          el.src = s;
          el.async = true;
          el.defer = true;
          el.setAttribute("data-ib-src", s);
          el.onload = () => resolve();
          el.onerror = () => reject(new Error(`Failed to load ${s}`));
          document.head.appendChild(el);
        } catch (err) {
          reject(err);
        }
      });
    };

    // For PJAX-swapped pages that rely on a non-idempotent IIFE script (e.g. checkout.js),
    // we need to re-execute the script after each navigation because <script> tags from
    // destination pages are not executed when we swap DOM.
    const reloadPageScript = (src) => {
      return new Promise((resolve, reject) => {
        try {
          const s = String(src || "").trim();
          if (!s) return resolve();
          const base = new URL(s, window.location.origin);
          const key = base.pathname;

          // Remove any previously injected instance of this page script.
          try {
            const old = Array.from(document.querySelectorAll(`script[data-ib-page-src="${key}"]`));
            for (const el of old) {
              try { el.parentNode?.removeChild?.(el); } catch (_) {}
            }
          } catch (_) {}

          // Cache-bust so browsers actually re-run the script.
          const u = new URL(base.toString());
          u.searchParams.set("ibv", String(Date.now()));

          const el = document.createElement("script");
          el.src = u.toString();
          el.async = true;
          el.defer = true;
          el.setAttribute("data-ib-page-src", key);
          el.onload = () => resolve();
          el.onerror = () => reject(new Error(`Failed to load ${s}`));
          document.head.appendChild(el);
        } catch (err) {
          reject(err);
        }
      });
    };

    const afterNavigation = async (u) => {
      try {
        const url = (u instanceof URL) ? u : new URL(String(u), window.location.origin);
        if (isShopPathname(url.pathname)) {
          ensureStylesheet("/shop/shop.css");

          const path = lower(String(url.pathname || ""));
          const isCheckout = path.endsWith("/shop/checkout.html");

          if (isCheckout) {
            // Checkout is an IIFE and must re-run on each PJAX swap.
            await reloadPageScript("/shop/checkout.js");
            return;
          }

          await loadScriptOnce("/shop/shop.js");
          try { window.IBShop?.init?.(); } catch (_) {}
        }
      } catch (_) {}
    };

    const isHijackableLink = (a) => {
      try {
        if (!a) return false;
        if (a.target && a.target !== "_self") return false;
        if (a.hasAttribute("download")) return false;
        const href = a.getAttribute("href") || "";
        if (!href) return false;
        const h = href.trim();
        if (h.startsWith("mailto:") || h.startsWith("tel:")) return false;
        if (h.startsWith("#")) return false;

        const base = a.baseURI || window.location.href;
        const url = new URL(h, base);
        if (url.origin !== window.location.origin) return false;
        const p = lower(url.pathname || "");
        if (p.startsWith("/assets/")) return false;

        // Pages that rely on inline scripts (not executed during PJAX swaps).
        const lp = p.replace(/^\/en\//, "/");
        if (lp === "/admin" || lp.startsWith("/admin/")) return false;
        if (lp === "/login" || lp.startsWith("/login/")) return false;
        if (lp === "/account" || lp.startsWith("/account/")) return false;
        if (lp === "/orders" || lp.startsWith("/orders/")) return false;
        if (lp === "/pay" || lp.startsWith("/pay/")) return false;

        // Allow landing pages like /fu-bookkeeping/ to be PJAXed; the actual tool lives under /assets/.
        // Avoid hijacking direct file downloads
        const last = p.split("/").filter(Boolean).slice(-1)[0] || "";
        if (last.includes(".") && !last.endsWith(".html")) return false;
        return true;
      } catch (_) {
        return false;
      }
    };

    const swapFromDoc = (doc) => {
      const newContainer = doc.querySelector(".container");
      const curContainer = document.querySelector(".container");
      if (!newContainer || !curContainer) throw new Error("Missing .container");

      const curMain = document.getElementById("ib-main");
      if (!curMain) {
        // Shouldn't happen on main pages, but keep a safe fallback.
        throw new Error("Missing #ib-main");
      }

      // Swap ONLY the page content.
      // Do NOT copy #site-topbar, nor the deferred scripts that would otherwise be duplicated.
      const isSkippableNode = (n) => {
        try {
          if (!n) return true;
          if (n.nodeType === Node.ELEMENT_NODE) {
            const el = /** @type {HTMLElement} */ (n);
            if (el.id === "site-topbar") return true;
            if (el.id === "ib-spotify-player") return true;
            if (el.tagName === "SCRIPT") {
              const raw = String(el.getAttribute("src") || "");
              const src = raw.toLowerCase();
              if (src.includes("/assets/site.js") || src.includes("/assets/site-deeplinks.js")) return true;
              if (src.includes("/shop/shop.js")) return true;
              try {
                const base = el.ownerDocument?.baseURI || window.location.href;
                const p = new URL(raw, base).pathname.toLowerCase();
                if (p === "/shop/shop.js") return true;
              } catch (_) {}
            }
          }
          return false;
        } catch (_) {
          return false;
        }
      };

      // Clear current main content
      try { curMain.innerHTML = ""; } catch (_) {}

      // Import the destination page's content nodes into #ib-main
      const nodes = Array.from(newContainer.childNodes || []).filter((n) => !isSkippableNode(n));
      for (const n of nodes) {
        if (n.nodeType === Node.ELEMENT_NODE && n.id === "ib-main") {
          for (const child of Array.from(n.childNodes).filter((node) => !isSkippableNode(node))) {
            curMain.appendChild(document.importNode(child, true));
          }
          continue;
        }
        try {
          curMain.appendChild(document.importNode(n, true));
        } catch (_) {
          // ignore
        }
      }

      const metadataSelector = 'meta[name="description"], meta[name="robots"], meta[property^="og:"], meta[property^="article:"], meta[name^="twitter:"], link[rel="canonical"], link[rel="alternate"][hreflang], script[type="application/ld+json"]';
      for (const node of document.head.querySelectorAll(metadataSelector)) node.remove();
      for (const node of doc.head.querySelectorAll(metadataSelector)) document.head.appendChild(document.importNode(node, true));

      try { document.title = doc.title || document.title; } catch (_) {}
      try {
        const lang = String(doc.documentElement?.getAttribute?.("lang") || "").trim();
        if (lang) document.documentElement.setAttribute("lang", lang);
      } catch (_) {}

      const syncMeta = (name) => {
        try {
          const src = doc.querySelector(`meta[name="${name}"]`);
          const content = src ? (src.getAttribute("content") || "") : null;
          const cur = document.querySelector(`meta[name="${name}"]`);
          if (content !== null) {
            if (cur) cur.setAttribute("content", content);
            else {
              const m = document.createElement("meta");
              m.setAttribute("name", name);
              m.setAttribute("content", content);
              document.head.appendChild(m);
            }
          } else {
            if (cur) cur.remove();
          }
        } catch (_) {}
      };

      syncMeta("ib-topbar-cta-label");
      syncMeta("ib-topbar-cta-href");
      syncMeta("ib-spotify-default");
      syncMeta("ib-nav-section");

      ensureMainRegion();
      placeSpotifyPlayerInHeader();
      updateTopbarHeightVar();
      refreshYear();
    };

    const navigate = async (url, { replace = false } = {}) => {
      const u = legacyArticleUrl((url instanceof URL) ? url : new URL(String(url), window.location.origin));
      const res = await fetch(u.toString(), {
        method: "GET",
        headers: { "X-IB-PJAX": "1" },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Navigation failed: ${res.status}`);
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      swapFromDoc(doc);
      if (replace) history.replaceState({}, "", u.toString());
      else history.pushState({}, "", u.toString());
      refreshTopbar();
      try { window.SiteDeepLinks?.refresh?.(); } catch (_) {}

      try { await afterNavigation(u); } catch (_) {}

      const scrollRoot = document.getElementById("ib-main") || document.scrollingElement || document.documentElement;

      if (u.hash) {
        const id = u.hash.slice(1);
        const el = id ? document.getElementById(id) : null;
        if (el && typeof el.scrollIntoView === "function") {
          try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (_) { el.scrollIntoView(true); }
        }
      } else {
        try { scrollRoot.scrollTop = 0; } catch (_) {}
        try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (_) { try { window.scrollTo(0, 0); } catch (_) {} }
      }
    };

    const findAnchorFromEvent = (e) => {
      try {
        if (!e) return null;

        // Prefer composedPath so clicks on SVG <path> inside <a> still resolve.
        if (typeof e.composedPath === "function") {
          const path = e.composedPath();
          for (const n of path) {
            if (!n) continue;
            if (n.nodeType !== Node.ELEMENT_NODE) continue;
            const el = /** @type {Element} */ (n);
            if (String(el.tagName || "").toUpperCase() === "A") return /** @type {HTMLAnchorElement} */ (el);
          }
        }

        // Fallback: walk up from target.
        let cur = e.target;
        if (cur && cur.nodeType === Node.TEXT_NODE) cur = cur.parentElement;
        while (cur) {
          if (cur.nodeType === Node.ELEMENT_NODE) {
            const el = /** @type {Element} */ (cur);
            if (String(el.tagName || "").toUpperCase() === "A") return /** @type {HTMLAnchorElement} */ (el);
          }
          cur = cur.parentNode;
        }
      } catch (_) {}
      return null;
    };

    document.addEventListener("click", (e) => {
      // Respect normal browser behaviors: middle click, modifiers, etc.
      try {
        if (e.defaultPrevented) return;
        if (typeof e.button === "number" && e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      } catch (_) {}

      const a = findAnchorFromEvent(e);
      if (!isHijackableLink(a)) return;
      try {
        const href = a.getAttribute("href");
        if (!href) return;
        const u = new URL(href, a.baseURI || window.location.href);
        // If only the hash changes on the same page, let the browser handle it.
        if (u.pathname === window.location.pathname && u.search === window.location.search && u.hash) return;

        e.preventDefault();
        navigate(u).catch(() => {
          // Fallback to normal navigation
          window.location.href = u.toString();
        });
      } catch (_) {}
    }, { capture: true });

    window.addEventListener("popstate", () => {
      const u = new URL(window.location.href);
      navigate(u, { replace: true }).catch(() => {
        // If PJAX fails, do nothing; user can refresh.
      });
    });

    // Ensure correct mode on initial load, and eagerly init shop if needed.
    try { afterNavigation(new URL(window.location.href)); } catch (_) {}
  }
})();
