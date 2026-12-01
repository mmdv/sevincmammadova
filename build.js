#!/usr/bin/env node
/*
 * Builds the static site from content/site.json and content/articles.json.
 * No dependencies: run `node build.js`.
 *
 * Output (clean URLs, every page is plain pre-rendered HTML):
 *   index.html                  /
 *   articles/index.html         /articles/
 *   articles/<slug>/index.html  /articles/<slug>/
 *   about/index.html            /about/
 *   404.html
 *   sitemap.xml, robots.txt, feed.xml, site.webmanifest
 *   blogs/<slug>/index.html     redirects from the old sevincmammadova.com URLs
 *   _redirects, .htaccess       server-side 301s for the same old URLs
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const SITE = read("content/site.json");
const ARTICLES = read("content/articles.json").sort((a, b) => b.date.localeCompare(a.date));
const EXPERIENCE = read("content/experience.json");
const BY_SLUG =Object.fromEntries(ARTICLES.map((a) => [a.slug, a]));
const FEATURED = (SITE.featured || []).map((s) => BY_SLUG[s]).filter(Boolean);
if (!FEATURED.length) FEATURED.push(...ARTICLES.slice(0, 4));

const BASE = SITE.siteUrl.replace(/\/$/, "");
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const PASTELS = ["cream", "rose", "iris", "avocado", "aqua", "peach"];
const LOCALES = { en: "en_US", az: "az_AZ", tr: "tr_TR" };
const LANG_NAMES = { az: "Azerbaijani", tr: "Turkish", en: "English" };
const SOCIAL = SITE.social.filter((s) => s.url);
const DEFAULT_IMAGE = { src: "assets/img/og-default.jpg", width: 1200, height: 630, alt: SITE.name + " — " + SITE.role };

// ---------- helpers ----------
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const abs = (p) => BASE + "/" + p.replace(/^\//, "");
const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
const clip = (s, n = 155) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "").replace(/[\s,.;:…-]+$/, "") + "…");
const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function imageSize(file) {
  // Reads width/height from WebP, PNG or JPEG headers so <img> gets width/height (no layout shift).
  try {
    const b = fs.readFileSync(path.join(ROOT, file));
    if (b.toString("ascii", 0, 4) === "RIFF") {
      const kind = b.toString("ascii", 12, 16);
      if (kind === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      if (kind === "VP8L") {
        const n = b.readUInt32LE(21);
        return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 };
      }
      if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    }
    if (b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        const marker = b[i + 1];
        const len = b.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xc3) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        i += 2 + len;
      }
    }
  } catch (e) {}
  return { width: 0, height: 0 };
}
const exists = (p) => fs.existsSync(path.join(ROOT, p));

// Content fingerprint for CSS/JS URLs (style.css?v=abc123), so CDN and browser caches
// never serve an old copy after an update.
const version = (p) => crypto.createHash("md5").update(fs.readFileSync(path.join(ROOT, p))).digest("hex").slice(0, 10);
const CSS_V = version("assets/css/site.css");
const JS_V = version("assets/js/site.js");

// Social share image per article: prefer a .jpg next to the .webp cover (best support across networks).
function shareImage(a) {
  const jpg = a.image.replace(/\.webp$/, ".jpg");
  const src = exists(jpg) ? jpg : a.image;
  return { src, ...imageSize(src), alt: a.title };
}

ARTICLES.forEach((a) => {
  Object.assign(a, imageSize(a.image));
  a.url = `articles/${a.slug}/`;
  a.wordCount = plain(a.body).split(" ").length;
});

// ---------- icons (Feather-style strokes, MIT) ----------
const ICONS = {
  instagram:
    '<rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>',
  linkedin:
    '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>',
  tiktok: '<path d="M14 3v11.5a4.5 4.5 0 1 1-4.5-4.5"/><path d="M14 3c.4 2.9 2.6 5 5.5 5.2"/>',
  mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
};
const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

function socialLinks(cls, withLabels) {
  return SITE.social
    .map((s) => {
      const href = s.url || "#";
      const ext = s.url && !s.url.startsWith("mailto:") ? ' target="_blank" rel="me noopener"' : "";
      const todo = s.url ? "" : ' data-todo="add link in content/site.json"';
      return `<a class="${cls}" href="${esc(href)}"${ext}${todo} aria-label="${esc(s.label)}">${icon(s.icon)}${withLabels ? `<span class="hl">${esc(s.label)}</span>` : ""}</a>`;
    })
    .join("");
}

// ---------- structured data ----------
const PERSON_ID = BASE + "/#person";
const WEBSITE_ID = BASE + "/#website";

function personLD() {
  const p = {
    "@type": "Person",
    "@id": PERSON_ID,
    name: SITE.name,
    alternateName: SITE.alternateNames,
    jobTitle: SITE.jobTitle,
    description: SITE.description,
    url: abs("about/"),
    image: abs(SITE.portrait || DEFAULT_IMAGE.src),
    knowsAbout: SITE.knowsAbout,
    knowsLanguage: (SITE.languages || []).map((l) => ({ "@type": "Language", name: l.name, alternateName: l.code })),
    sameAs: SOCIAL.filter((s) => !s.url.startsWith("mailto:")).map((s) => s.url),
  };
  const mail = SOCIAL.find((s) => s.url.startsWith("mailto:"));
  if (mail) p.email = mail.url;
  const ed = SITE.education;
  if (ed) {
    p.hasCredential = {
      "@type": "EducationalOccupationalCredential",
      credentialCategory: "degree",
      name: `Degree in ${ed.field}`,
      dateCreated: String(ed.year),
    };
    if (ed.university) p.hasCredential.recognizedBy = { "@type": "CollegeOrUniversity", name: ed.university };
  }
  // Schools from content/experience.json
  const schools = (EXPERIENCE.groups.find((g) => g.label === "Education") || { items: [] }).items;
  if (schools.length)
    p.alumniOf = schools.map((s) => {
      const [locality, country] = (s.location || "").split(", ").filter(Boolean).slice(-2);
      const o = { "@type": s.orgType || "EducationalOrganization", name: s.org };
      if (s.url) o.url = s.url;
      if (country) o.address = { "@type": "PostalAddress", addressLocality: locality, addressCountry: country };
      return o;
    });
  return p;
}
const websiteLD = () => ({
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  url: BASE + "/",
  name: SITE.name,
  alternateName: SITE.penName,
  description: SITE.description,
  inLanguage: "en",
  publisher: { "@id": PERSON_ID },
});
const breadcrumbLD = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(url) })),
});
const graph = (...nodes) => ld({ "@context": "https://schema.org", "@graph": [websiteLD(), personLD(), ...nodes] });

// ---------- page shell ----------
function page({ title, description, urlPath, root, active = "", lang = "en", type = "website", image = DEFAULT_IMAGE, head = "", jsonld = "", body }) {
  const canonical = abs(urlPath);
  const desc = esc(description || SITE.description);
  const imgUrl = abs(image.src);
  const link = (p) => root + p || "./";
  const nav = [
    ["home", "", "Home"],
    ["articles", "articles/", "Articles"],
    ["experience", "experience/", "Experience"],
    ["about", "about/", "About"],
  ]
    .map(([key, href, label]) => `<a href="${link(href)}"${key === active ? ' aria-current="page"' : ""}>${label}</a>`)
    .join("");
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${desc}">
<meta name="author" content="${esc(SITE.name)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${canonical}">
<meta name="theme-color" content="${SITE.themeColor}">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:locale" content="${LOCALES[lang] || SITE.locale}">
<meta property="og:type" content="${type}">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="${imgUrl}">
${image.width ? `<meta property="og:image:width" content="${image.width}">\n<meta property="og:image:height" content="${image.height}">\n` : ""}<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${imgUrl}">
<meta name="twitter:image:alt" content="${esc(image.alt)}">
${head}<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="icon" href="${root}favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${root}apple-touch-icon.png">
<link rel="manifest" href="${root}site.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.name)} — Articles" href="${abs("feed.xml")}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,350;0,9..144,680;1,9..144,350;1,9..144,680&family=Source+Code+Pro:wght@500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${root}assets/css/site.css?v=${CSS_V}">
<script>document.documentElement.classList.add("js");setTimeout(function(){if(!window.siteReady)document.documentElement.classList.remove("js")},2500)</script>
${jsonld}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <nav class="site-nav" aria-label="Main">${nav}</nav>
  <a class="logo" href="${link("")}" aria-label="${esc(SITE.name)} — home">${esc(SITE.firstName)}<span>.</span></a>
  <span class="header-tag">${esc(SITE.penName)}</span>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <a class="logo logo-small" href="${link("")}" aria-label="${esc(SITE.name)} — home">${esc(SITE.firstName)}<span>.</span></a>
  <nav class="social" aria-label="Social">${socialLinks("social-icon", false)}</nav>
  <p class="meta">© ${new Date().getFullYear()} ${esc(SITE.name)}</p>
</footer>
<script src="${root}assets/js/site.js?v=${JS_V}" defer></script>
</body>
</html>
`;
}

// ---------- building blocks ----------
function img(a, root, { eager = false, cls = "" } = {}) {
  const dims = a.width ? ` width="${a.width}" height="${a.height}"` : "";
  const load = eager ? ' fetchpriority="high"' : ' loading="lazy"';
  return `<img${cls ? ` class="${cls}"` : ""} src="${root}${a.image}" alt="${esc(a.title)}"${dims}${load} decoding="async">`;
}

function card(a, i, root) {
  return `<article class="card reveal" data-category="${esc(a.category)}" style="--card-bg: var(--${PASTELS[i % PASTELS.length]})">
  <a class="card-link" href="${root}${a.url}" aria-label="${esc(a.title)}"></a>
  <div class="card-img">${img(a, root)}</div>
  <div class="card-body">
    <span class="chip">${esc(a.category)}</span>
    <h3 class="card-title" lang="${a.lang}"><span class="hl">${esc(a.title)}</span></h3>
    <p class="meta"><time datetime="${a.date}">${fmtDate(a.date)}</time> — ${a.readMins} min read</p>
  </div>
</article>`;
}

const section = (label, inner, cls = "", id = "") =>
  `<section class="section ${cls}"${id ? ` id="${id}"` : ""} aria-labelledby="${slugify(label)}">
  <h2 class="side-label" id="${slugify(label)}">${esc(label)}</h2>
  <div class="section-body">${inner}</div>
</section>`;
function slugify(s) {
  return "s-" + s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function portrait(root, cls, src = SITE.portrait) {
  if (src) {
    const d = imageSize(src);
    const dims = d.width ? ` width="${d.width}" height="${d.height}"` : "";
    return `<img class="${cls}" src="${root}${src}" alt="${esc(SITE.portraitAlt)}"${dims} decoding="async">`;
  }
  const initials = SITE.name.split(" ").map((w) => w[0]).join("").slice(0, 2);
  return `<div class="${cls} monogram" role="img" aria-label="${esc(SITE.portraitAlt)}"><span>${esc(initials)}</span></div>`;
}

const factsList = (cls) =>
  `<dl class="facts ${cls}">${SITE.facts.map((f) => `<div><dt class="meta">${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join("")}</dl>`;

// ---------- pages ----------
function buildHome() {
  const root = "";
  const cards = FEATURED.slice(0, 4).map((a, i) => card(a, i, root)).join("");
  const body = `
<section class="hero">
  <h1 class="hero-title reveal">${SITE.heroHtml}</h1>
  <p class="sr-only">${esc(SITE.name)} — ${esc(SITE.role)}.</p>
  <div class="hero-actions reveal">
    <a class="btn" href="articles/"><span>Read the articles</span></a>
    <a class="text-link" href="about/"><span class="hl">About me</span></a>
  </div>
</section>
${section("Selected writing", `<div class="card-row">${cards}</div><p class="more reveal"><a class="text-link" href="articles/"><span class="hl">All ${ARTICLES.length} articles →</span></a></p>`)}
${section(
  "About",
  `<div class="about-teaser reveal">
  ${portrait(root, "avatar", SITE.avatar || SITE.portrait)}
  <div>
    <p class="lead">${esc(SITE.aboutLead)}</p>
    <p>${esc(SITE.about[0])}</p>
    ${factsList("")}
    <p class="more more-links"><a class="text-link" href="about/"><span class="hl">More about me →</span></a><a class="text-link" href="experience/"><span class="hl">Experience →</span></a></p>
  </div>
</div>`
)}`;
  return page({
    title: `${SITE.name} — ${SITE.role}`,
    urlPath: "",
    root,
    active: "home",
    type: "website",
    jsonld: graph({
      "@type": "WebPage",
      "@id": BASE + "/#webpage",
      url: BASE + "/",
      name: `${SITE.name} — ${SITE.role}`,
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": PERSON_ID },
      inLanguage: "en",
    }),
    body,
  });
}

function buildArticlesIndex() {
  const root = "../";
  const first = FEATURED[0];
  const rest = ARTICLES.filter((a) => a !== first);
  const cats = [...new Set(ARTICLES.map((a) => a.category))].sort();
  const count = (c) => ARTICLES.filter((a) => a.category === c).length;
  const filters =
    `<button type="button" class="filter" aria-pressed="true" data-filter="all">All <sup>${ARTICLES.length}</sup></button>` +
    cats.map((c) => `<button type="button" class="filter" aria-pressed="false" data-filter="${esc(c)}">${esc(c)} <sup>${count(c)}</sup></button>`).join("");
  const feature = `<article class="feature reveal" data-category="${esc(first.category)}">
  <a class="feature-img" href="${root}${first.url}" tabindex="-1" aria-hidden="true">${img(first, root, { eager: true })}</a>
  <div class="feature-body">
    <span class="chip">${esc(first.category)}</span>
    <h3 class="feature-title" lang="${first.lang}"><a href="${root}${first.url}"><span class="hl">${esc(first.title)}</span></a></h3>
    <p lang="${first.lang}">${esc(first.excerpt)}</p>
    <p class="meta"><time datetime="${first.date}">${fmtDate(first.date)}</time> — ${first.readMins} min read</p>
  </div>
</article>`;
  const cards = rest.map((a, i) => card(a, i + 1, root)).join("");
  const body = `
<section class="page-head">
  <p class="meta reveal">Writing · ${ARTICLES.length} pieces</p>
  <h1 class="page-title reveal">Articles</h1>
  <p class="page-sub reveal">Writing on health, society and current affairs by ${esc(SITE.name)}, as <em>${esc(SITE.penName)}</em>. Most pieces are in Azerbaijani.</p>
  <div class="filters reveal" role="group" aria-label="Filter by category">${filters}</div>
</section>
${section("Featured", feature, "js-filter-scope")}
${section("All writing", `<div class="card-grid">${cards}</div>`, "js-filter-scope")}`;
  const title = `Articles — ${SITE.name} (${SITE.penName})`;
  return page({
    title,
    description: `Articles on health, society and current affairs by ${SITE.name}, written as ${SITE.penName}: ${ARTICLES.length} pieces on women’s health, current affairs, family and identity.`,
    urlPath: "articles/",
    root,
    active: "articles",
    jsonld: graph(
      {
        "@type": ["CollectionPage", "Blog"],
        "@id": abs("articles/") + "#blog",
        url: abs("articles/"),
        name: title,
        isPartOf: { "@id": WEBSITE_ID },
        author: { "@id": PERSON_ID },
        inLanguage: "en",
        blogPost: ARTICLES.map((a) => ({
          "@type": "BlogPosting",
          headline: a.title,
          url: abs(a.url),
          datePublished: a.date,
          inLanguage: a.lang,
          image: abs(a.image),
        })),
      },
      breadcrumbLD([
        ["Home", ""],
        ["Articles", "articles/"],
      ])
    ),
    body,
  });
}

function buildAbout() {
  const root = "../";
  const paras = SITE.about.map((p) => `<p>${esc(p)}</p>`).join("");
  const body = `
<section class="page-head">
  <p class="meta reveal">About</p>
  <h1 class="page-title reveal">${esc(SITE.name)}</h1>
  <p class="page-sub reveal">${esc(SITE.role)}</p>
</section>
${section(
  "Story",
  `<div class="about reveal">
  ${portrait(root, "portrait")}
  <div class="prose">
    <p class="lead">${esc(SITE.aboutLead)}</p>
    ${paras}
  </div>
</div>`
)}
${section("At a glance", `<div class="reveal">${factsList("facts-large")}<p class="more"><a class="text-link" href="${root}experience/"><span class="hl">Education &amp; experience →</span></a></p></div>`)}
${section("Find me", `<nav class="link-list reveal" aria-label="Contact and social">${socialLinks("link-big", true)}</nav>`, "", "contact")}`;
  return page({
    title: `About ${SITE.name} — ${SITE.role}`,
    description: SITE.description,
    urlPath: "about/",
    root,
    active: "about",
    type: "profile",
    head: `<meta property="profile:first_name" content="${esc(SITE.firstName)}">\n<meta property="profile:last_name" content="${esc(SITE.name.split(" ").slice(1).join(" "))}">\n`,
    jsonld: graph(
      {
        "@type": "ProfilePage",
        "@id": abs("about/") + "#webpage",
        url: abs("about/"),
        name: `About ${SITE.name}`,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
        inLanguage: "en",
      },
      breadcrumbLD([
        ["Home", ""],
        ["About", "about/"],
      ])
    ),
    body,
  });
}

// ---------- experience ----------
function fmtMonth(s) {
  if (!s) return "";
  const [y, m] = s.split("-").map(Number);
  return m ? `${MONTHS[m - 1]} ${y}` : String(y);
}
function fmtRange(it) {
  const a = fmtMonth(it.start);
  const b = fmtMonth(it.end);
  return b && b !== a ? `${a} – ${b}` : a;
}
const isoRange = (it) => `<time datetime="${it.start}">${fmtMonth(it.start)}</time>${it.end && it.end !== it.start ? ` – <time datetime="${it.end}">${fmtMonth(it.end)}</time>` : ""}`;

function expItem(it) {
  const org = it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener"><span class="hl">${esc(it.org)}</span></a>` : esc(it.org);
  const tags = (it.tags || []).map((t) => `<li class="chip">${esc(t)}</li>`).join("");
  return `<li class="exp-item reveal">
  <p class="exp-date meta">${isoRange(it)}</p>
  <div class="exp-body">
    <h3 class="exp-title">${esc(it.title)}</h3>
    <p class="exp-org">${org}${it.type ? ` <span class="exp-type">· ${esc(it.type)}</span>` : ""}</p>
    ${it.location ? `<p class="meta exp-loc">${esc(it.location)}</p>` : ""}
    ${it.description ? `<p class="exp-desc">${esc(it.description)}</p>` : ""}
    ${tags ? `<ul class="exp-tags" aria-label="Skills">${tags}</ul>` : ""}
  </div>
</li>`;
}

function buildExperience() {
  const root = "../";
  const stats = EXPERIENCE.stats
    .map((s, i) => `<li class="stat reveal" style="--card-bg: var(--${PASTELS[i % PASTELS.length]})"><span class="stat-value">${esc(s.value)}</span><span class="stat-label">${esc(s.label)}</span></li>`)
    .join("");
  const groups = EXPERIENCE.groups.map((g) => section(g.label, `<ol class="exp-list">${g.items.map(expItem).join("")}</ol>`)).join("\n");
  const body = `
<section class="page-head">
  <p class="meta reveal">Experience</p>
  <h1 class="page-title reveal">Education &amp; experience</h1>
  <p class="page-sub reveal">${esc(EXPERIENCE.intro)}</p>
</section>
<div class="stats-wrap"><ul class="stats">${stats}</ul></div>
${groups}
<section class="section">
  <span></span>
  <div class="section-body reveal"><a class="btn" href="${esc((SITE.social.find((s) => s.icon === "linkedin") || {}).url || root + "about/")}" target="_blank" rel="noopener"><span>Full profile on LinkedIn</span></a></div>
</section>`;
  const all = EXPERIENCE.groups.flatMap((g) => g.items);
  return page({
    title: `Experience — ${SITE.name}, medical doctor`,
    description: clip(
      `${SITE.name}’s education and experience: Medicine at the University of Latvia (2018–2025), surgical and internal medicine placements, Erasmus+ geriatrics in Porto, Demola research projects and published writing.`
    ),
    urlPath: "experience/",
    root,
    active: "experience",
    type: "profile",
    jsonld: graph(
      {
        "@type": "ProfilePage",
        "@id": abs("experience/") + "#webpage",
        url: abs("experience/"),
        name: `Experience — ${SITE.name}`,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
        inLanguage: "en",
        hasPart: {
          "@type": "ItemList",
          name: "Education and experience",
          itemListElement: all.map((it, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: `${it.title} — ${it.org}`,
            description: [fmtRange(it), it.location, it.description].filter(Boolean).join(". "),
          })),
        },
      },
      breadcrumbLD([
        ["Home", ""],
        ["Experience", "experience/"],
      ])
    ),
    body,
  });
}

function buildArticle(a, idx) {
  const root = "../../";
  const newer = ARTICLES[idx - 1];
  const older = ARTICLES[idx + 1];
  const pn = (x, label) =>
    x ? `<a class="pn" href="${root}${x.url}" rel="${label.includes("Newer") ? "prev" : "next"}"><span class="meta">${label}</span><span class="hl" lang="${x.lang}">${esc(x.title)}</span></a>` : "<span></span>";
  const share = shareImage(a);
  const body = `
<article class="post">
  <header class="post-head">
    <nav class="meta reveal" aria-label="Breadcrumb"><a href="${root}articles/">Articles</a> / <span class="chip">${esc(a.category)}</span></nav>
    <h1 class="post-title reveal">${esc(a.title)}</h1>
    <p class="meta reveal"><a href="${root}about/" rel="author">${esc(SITE.penName)}</a> — <time datetime="${a.date}">${fmtDate(a.date)}</time> — ${a.readMins} min read</p>
  </header>
  <figure class="post-cover reveal">${img(a, root, { eager: true })}</figure>
  <div class="post-content">${a.body.replace(/src="assets\//g, `loading="lazy" decoding="async" src="${root}assets/`).replace(/<img ([^>]*)alt=""/g, `<img $1alt="${esc(a.title)}"`)}</div>
  <p class="post-source meta" lang="en">First published on <a href="${esc(a.source)}" rel="noopener">sevincmammadova.com</a></p>
  <nav class="post-nav" aria-label="More articles" lang="en">${pn(newer, "← Newer")}${pn(older, "Older →")}</nav>
</article>`;
  return page({
    title: `${a.title} — ${SITE.penName}`,
    description: clip(a.excerpt),
    urlPath: a.url,
    root,
    active: "articles",
    lang: a.lang,
    type: "article",
    image: share,
    head:
      `<meta property="article:published_time" content="${a.date}">\n` +
      `<meta property="article:modified_time" content="${a.modified || a.date}">\n` +
      `<meta property="article:author" content="${abs("about/")}">\n` +
      `<meta property="article:section" content="${esc(a.category)}">\n` +
      `<meta property="og:locale:alternate" content="en_US">\n`,
    jsonld: graph(
      {
        "@type": "BlogPosting",
        "@id": abs(a.url) + "#article",
        mainEntityOfPage: abs(a.url),
        url: abs(a.url),
        headline: a.title,
        description: clip(a.excerpt),
        image: { "@type": "ImageObject", url: abs(share.src), width: share.width, height: share.height },
        datePublished: a.date,
        dateModified: a.modified || a.date,
        author: { "@id": PERSON_ID, "@type": "Person", name: SITE.name, alternateName: SITE.penName, url: abs("about/") },
        publisher: { "@id": PERSON_ID },
        isPartOf: { "@id": abs("articles/") + "#blog" },
        articleSection: a.category,
        inLanguage: a.lang,
        wordCount: a.wordCount,
        timeRequired: `PT${a.readMins}M`,
        isBasedOn: a.source,
      },
      breadcrumbLD([
        ["Home", ""],
        ["Articles", "articles/"],
        [a.title, a.url],
      ])
    ),
    body,
  });
}

function build404() {
  const body = `
<section class="page-head">
  <p class="meta reveal">404</p>
  <h1 class="page-title reveal">Page not found</h1>
  <p class="page-sub reveal">The page you’re looking for has moved or doesn’t exist.</p>
  <div class="hero-actions reveal">
    <a class="btn" href="/articles/"><span>Browse the articles</span></a>
    <a class="text-link" href="/"><span class="hl">Go home</span></a>
  </div>
</section>`;
  return page({ title: `Page not found — ${SITE.name}`, urlPath: "404.html", root: "/", body })
    .replace('<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">', '<meta name="robots" content="noindex">')
    .replace(/<link rel="canonical"[^>]*>\n/, "");
}

// ---------- feeds and crawler files ----------
function sitemap() {
  const urls = [
    ["", BUILD_DATE, "1.0", DEFAULT_IMAGE.src],
    ["articles/", ARTICLES[0].date > BUILD_DATE ? ARTICLES[0].date : BUILD_DATE, "0.9", null],
    ["about/", BUILD_DATE, "0.8", SITE.portrait || null],
    ["experience/", BUILD_DATE, "0.8", null],
    ...ARTICLES.map((a) => [a.url, a.modified || a.date, "0.7", a.image]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls
  .map(
    ([u, mod, pr, im]) =>
      `  <url><loc>${abs(u)}</loc><lastmod>${mod}</lastmod><priority>${pr}</priority>${im ? `<image:image><image:loc>${abs(im)}</image:loc></image:image>` : ""}</url>`
  )
  .join("\n")}
</urlset>
`;
}

const robots = () => `User-agent: *
Allow: /
Disallow: /content/

Sitemap: ${abs("sitemap.xml")}
`;

function rss() {
  const items = ARTICLES.map(
    (a) => `    <item>
      <title>${esc(a.title)}</title>
      <link>${abs(a.url)}</link>
      <guid isPermaLink="true">${abs(a.url)}</guid>
      <pubDate>${new Date(a.date + "T09:00:00Z").toUTCString()}</pubDate>
      <category>${esc(a.category)}</category>
      <dc:creator>${esc(SITE.name)}</dc:creator>
      <description>${esc(a.excerpt)}</description>
      <enclosure url="${abs(a.image)}" type="image/webp" length="${fs.statSync(path.join(ROOT, a.image)).size}"/>
    </item>`
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(SITE.name)} — Articles</title>
    <link>${abs("articles/")}</link>
    <atom:link href="${abs("feed.xml")}" rel="self" type="application/rss+xml"/>
    <description>${esc(SITE.description)}</description>
    <language>az</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

const manifest = () =>
  JSON.stringify(
    {
      name: SITE.name,
      short_name: SITE.firstName,
      description: SITE.description,
      start_url: "/",
      display: "browser",
      background_color: "#ffffff",
      theme_color: SITE.themeColor,
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
      ],
    },
    null,
    2
  ) + "\n";

// Old site URLs → new URLs. Static stubs work on any host; _redirects/.htaccess give real 301s where supported.
const OLD = [
  ...ARTICLES.map((a) => [`/blogs/${a.slug}`, `/${a.url}`]),
  ["/blog/health", "/articles/?category=Health"],
  ["/blog/publications", "/articles/?category=Society"],
];
const stub = (to) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved — ${esc(SITE.name)}</title>
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${abs(to.split("?")[0])}">
<meta http-equiv="refresh" content="0; url=${esc(to)}">
</head>
<body><p>This page has moved to <a href="${esc(to)}">${esc(abs(to))}</a>.</p></body>
</html>
`;
const netlifyRedirects = () => OLD.map(([from, to]) => `${from}  ${to}  301!\n${from}/  ${to}  301!`).join("\n") + "\n";
const htaccess = () =>
  `ErrorDocument 404 /404.html
<IfModule mod_rewrite.c>
RewriteEngine On
${OLD.map(([from, to]) => {
  const [p, q] = to.split("?");
  return `RewriteRule ^${from.slice(1)}/?$ ${p}${q ? "?" + q : ""} [R=301,L]`;
}).join("\n")}
</IfModule>
`;

// ---------- write everything ----------
function write(rel, text) {
  const full = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

// Remove previously generated article/redirect folders so deleted articles don't linger.
for (const dir of ["articles", "blogs", "blog"]) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });

write("index.html", buildHome());
write("articles/index.html", buildArticlesIndex());
write("about/index.html", buildAbout());
write("experience/index.html", buildExperience());
ARTICLES.forEach((a, i) => write(`articles/${a.slug}/index.html`, buildArticle(a, i)));
write("404.html", build404());
write("sitemap.xml", sitemap());
write("robots.txt", robots());
write("feed.xml", rss());
write("site.webmanifest", manifest());
OLD.forEach(([from, to]) => write(from.slice(1) + "/index.html", stub(to)));
write("_redirects", netlifyRedirects());
write(".htaccess", htaccess());

console.log(`Built ${ARTICLES.length} articles + home, articles, about, 404, sitemap, robots, feed, manifest, redirects.`);
const missing = SITE.social.filter((s) => !s.url).map((s) => s.label);
if (missing.length) console.warn(`! Missing links in content/site.json: ${missing.join(", ")}`);
if (!SITE.portrait) console.warn("! No portrait yet: showing initials. Set \"portrait\" in content/site.json.");
if (!SITE.education.university) console.warn("! University name not set (education.university).");
