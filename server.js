const express = require('express');
const path = require('path');
const { buildResumePdf } = require('./resume-pdf');
const { loadCvResult, toPdfProfile } = require('./cv-source');

const REMOTE_CV_CACHE = 'public, s-maxage=60, stale-while-revalidate=60';
const FALLBACK_CV_CACHE = 'public, s-maxage=60';

function cachePublicCv(res, sources) {
  const allRemote = sources.every((source) => source === 'remote');
  res.setHeader('Cache-Control', allRemote ? REMOTE_CV_CACHE : FALLBACK_CV_CACHE);
}
const app = express();
const PORT = process.env.PORT || 3000;

// Existing bookmarks should use the same CV as the download button.
for (const lang of ['en', 'pt']) {
  const filename = lang.toUpperCase() + "-Resume_Caio_Correia.pdf";
  app.get(["/public/" + filename, "/" + filename], (_req, res) => {
    res.redirect(302, `/resume.pdf?lang=${lang}`);
  });
}
app.use('/public', express.static(path.join(__dirname, 'public')));
app.get('/favicon.ico', (_req, res) => res.status(204).end());

const hackerearth = "https://www.hackerearth.com/@caiovaleriogoulartcorreia/";

const i18n = {
  pt: {
    greeting: "Olá, mundo.",
    heroTitle: "Eu sou",
    research: "Pesquisa",
    backToPortfolio: "Voltar ao portfólio",
    viewProjects: "Ver Projetos",
    talkToMe: "Falar Comigo",
    techJourney: "Trajetória Técnica",
    techArsenal: "Arsenal Tecnológico",
    education: "Educação",
    certifications: "Certificações",
    allRights: "Todos os direitos reservados.",
    skillsTitle: "Competências Técnicas",
    backendLabel: "Backend & APIs",
    cloudLabel: "Cloud & DevOps",
    dbLabel: "Bancos de Dados",
    systemsLabel: "Governança, Segurança & Conformidade",
    languagesLabel: "Idiomas",
    projectsTitle: "Projetos Relevantes",
    resumeBtn: "Ver Currículo",
    downloadPdf: "Baixar PDF",
    aiLabel: "Engenharia de IA & LLMs",
    viewCode: "Ver código",
    liveDemo: "Demo"
  },
  en: {
    greeting: "Hello, world.",
    heroTitle: "I'm",
    research: "Research",
    backToPortfolio: "Back to portfolio",
    viewProjects: "View Projects",
    talkToMe: "Talk to Me",
    techJourney: "Technical Journey",
    techArsenal: "Tech Arsenal",
    education: "Education",
    certifications: "Certifications",
    allRights: "All rights reserved.",
    skillsTitle: "Technical Skills",
    backendLabel: "Backend & APIs",
    cloudLabel: "Cloud & DevOps",
    dbLabel: "Databases",
    systemsLabel: "Governance, Security & Compliance",
    languagesLabel: "Languages",
    projectsTitle: "Relevant Projects",
    resumeBtn: "View Resume",
    downloadPdf: "Download PDF",
    aiLabel: "AI & LLM Engineering",
    viewCode: "View code",
    liveDemo: "Live demo"
  }
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(url) {
  if (typeof url !== "string" || url.trim() === "") return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return escapeHtml(url);
  } catch {
    return "";
  }
}

function pageLanguage(req) {
  return String(req.query.lang || '').toLowerCase() === 'pt' ? 'pt' : 'en';
}

function renderLanguageToggle(selected, compact = false) {
  const links = ["en", "pt"].map(lang => {
    const name = lang === "pt" ? "Português" : "English";
    return `<a id="btn-${lang}" href="?lang=${lang}" hreflang="${lang}" lang="${lang}" aria-label="${compact ? lang.toUpperCase() + ' · ' + name : name}" aria-current="${lang === selected}">${compact ? lang.toUpperCase() : name}</a>`;
  });
  return `<nav class="lang-toggle" aria-label="Language / Idioma">${links.join('')}</nav>`;
}

// Both translations are server-rendered. Links also work without JavaScript.
const languageScript = `
    <script>
        const languageLinks = document.querySelectorAll('.lang-toggle a');
        function setLanguage(lang) {
            document.documentElement.lang = lang;
            languageLinks.forEach(link => link.setAttribute('aria-current', String(link.hreflang === lang)));
        }
        languageLinks.forEach(link => link.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
            event.preventDefault();
            const url = new URL(location.href);
            url.searchParams.set('lang', link.hreflang);
            history.replaceState(null, '', url);
            setLanguage(link.hreflang);
        }));
    </script>`;
const languageStyles = `
        html[lang="en"] [data-lang="pt"], html[lang="pt"] [data-lang="en"] { display: none !important; }
        a:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }`;

function profileLink(value, host) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    if (![host, "www." + host].includes(url.hostname)) return "";
    return escapeHtml(url.href);
  } catch {
    return "";
  }
}

function contactFor(cv) {
  const { phone, email, github, linkedin, orcid } = cv.contact;
  const digits = phone.replace(/[\s().-]/g, "");
  const number = /^\+?\d{8,15}$/.test(digits) ? digits.replace(/^\+/, "") : "";
  return {
    github: profileLink(github, "github.com"),
    linkedin: profileLink(linkedin, "linkedin.com"),
    email: /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? escapeHtml(email) : "",
    phone: escapeHtml(phone),
    number: /^\d{10,11}$/.test(digits) ? "55" + number : number,
    orcid: /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(orcid) ? orcid : ""
  };
}

function orcidLink(contact) {
  return contact.orcid
    ? `<a class="orcid" href="https://orcid.org/${contact.orcid}" target="_blank" rel="noopener">ORCID ${contact.orcid}<span aria-hidden="true"> ↗</span></a>`
    : "";
}

function renderResearch(lang, cv, resume = false) {
  if (!cv.publications?.length) return "";
  const articles = cv.publications.map(publication => {
    const { title, meta, description, doi } = publication;
    const identifier = /^10\.\d{4,9}\/[-._;()/:a-z0-9]+$/i.test(doi)
      ? `<a class="doi" href="https://doi.org/${doi}" target="_blank" rel="noopener">DOI ${doi}<span aria-hidden="true"> ↗</span></a>` : "";
    const heading = resume ? "h4" : "h3";
    return `<article class="publication">
                <p class="venue">${escapeHtml(meta)}</p>
                <${heading}>${escapeHtml(title)}</${heading}>
                ${description ? `<p class="findings">${escapeHtml(description)}</p>` : ""}
                ${identifier}
            </article>`;
  }).join("");
  const heading = resume ? "h3" : "h2";
  return `<section class="research" data-lang="${lang}" lang="${lang}" aria-labelledby="research-${lang}">
            <${heading} id="research-${lang}" class="section-title">${i18n[lang].research}</${heading}>
            <div>${articles}</div>
        </section>`;
}

function bullets(items) {
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

function renderExperienceCards(cv) {
  return cv.experience.map((job) => {
    const meta = [job.period, job.company, job.location || ""].filter(Boolean).map(escapeHtml).join(" • ");
    const list = job.bullets.length ? `<ul>${bullets(job.bullets)}</ul>` : "";
    return `
                    <div class="card">
                        <div class="meta">${meta}</div>
                        <h3>${escapeHtml(job.role)}</h3>
                        ${list}
                    </div>`;
  }).join("");
}

function renderResumeJobs(cv) {
  return cv.experience.map((job) => {
    const meta = [job.company, job.location || "", job.period].filter(Boolean).map(escapeHtml).join(" • ");
    const list = job.bullets.length ? `<ul class="job-details">${bullets(job.bullets)}</ul>` : "";
    return `
            <div class="job">
                <div class="job-header">
                    <span class="job-title">${escapeHtml(job.role)}</span>
                    <span class="job-meta">${meta}</span>
                </div>
                ${list}
            </div>`;
  }).join("");
}

function projectLinks(project, lang) {
  const t = i18n[lang];
  const links = [];
  const url = safeUrl(project.url);
  const demo = safeUrl(project.demo);
  if (url) links.push(`<a href="${url}" target="_blank" rel="noopener">${t.viewCode}</a>`);
  if (demo) links.push(`<a href="${demo}" target="_blank" rel="noopener">${t.liveDemo}</a>`);
  return links;
}

function renderProjectCards(lang, cv) {
  return cv.projects.map((project) => {
    const links = projectLinks(project, lang);
    return `
                <div class="card">
                    <div class="meta">${escapeHtml(project.stack)}</div>
                    <h3>${escapeHtml(project.name)}</h3>
                    <p>${escapeHtml(project.desc)}</p>
                    <div class="project-links">${links.join("")}</div>
                </div>`;
  }).join("");
}

function renderResumeProjects(lang, cv) {
  return cv.projects.map((project) => {
    const links = projectLinks(project, lang);
    return `
            <div class="job">
                <div class="job-header">
                    <span class="job-title">${escapeHtml(project.name)}</span>
                    <span class="job-meta">${escapeHtml(project.stack)}</span>
                </div>
                <p class="project-copy">${escapeHtml(project.desc)}</p>
                <p class="project-links">${links.join(" · ")}</p>
            </div>`;
  }).join("");
}

function datedMeta(primary, period) {
  return [primary, period].filter(Boolean).join(" • ");
}

function renderEducationCards(cv) {
  return cv.education.map((item) => `
                 <div class="card">
                    <h3>${escapeHtml(item.course)}</h3>
                    <div class="meta">${escapeHtml(datedMeta(item.school, item.period))}</div>
                 </div>`).join("");
}

function renderResumeEducation(cv) {
  return cv.education.map((item) => `
            <div class="job">
                <div class="job-header">
                    <span class="job-title">${escapeHtml(item.course)}</span>
                    <span class="job-meta">${escapeHtml(datedMeta(item.school, item.period))}</span>
                </div>
            </div>`).join("");
}

function certificationMeta(item) {
  const id = item.credentialId ? `ID ${item.credentialId}` : "";
  return [item.issuer, item.date, id].filter(Boolean).map(escapeHtml).join(" • ");
}

function renderCertificationCards(cv) {
  return cv.certifications.map((item) => `
                 <div class="card">
                    <h3>${escapeHtml(item.name)}</h3>
                    <div class="meta">${certificationMeta(item)}</div>
                 </div>`).join("");
}

function renderResumeCertifications(cv) {
  return cv.certifications.map((item) => `
            <div class="job">
                <div class="job-header">
                    <span class="job-title">${escapeHtml(item.name)}</span>
                    <span class="job-meta">${certificationMeta(item)}</span>
                </div>
            </div>`).join("");
}

function renderSkillsGrid(lang, cv) {
  const t = i18n[lang];
  const groups = cv.skillGroups?.length ? cv.skillGroups : [
    { cat: t.aiLabel, items: cv.skills.ai },
    { cat: t.backendLabel, items: cv.skills.backend },
    { cat: t.cloudLabel, items: cv.skills.cloud },
    { cat: t.dbLabel, items: cv.skills.db },
    { cat: t.systemsLabel, items: cv.skills.systems }
  ];
  return `<div class="skills-grid">${groups.map(({ cat, items }) => `
                <div class="skill-category">
                    <strong>${escapeHtml(cat)}</strong>
                    <p>${escapeHtml(items)}</p>
                </div>`).join("")}
            </div>`;
}

function renderHero(lang, cv) {
  const t = i18n[lang];
  const contact = contactFor(cv);
  const paperName = cv.publications?.[0]?.title.split(":")[0];
  const researchLabel = paperName && paperName.length < 36 ? t.research + " · " + paperName : t.research;
  return `<section class="hero" data-lang="${lang}" lang="${lang}">
            <p class="greeting">${t.greeting}</p>
            <h1>${t.heroTitle} ${escapeHtml(cv.name)}.</h1>
            <p class="role">${escapeHtml(cv.title)} • ${escapeHtml(cv.location)}</p>
            <p>${escapeHtml(cv.about)}</p>
            <div class="btn-group">
                ${contact.github ? `<a href="${contact.github}" target="_blank" rel="noopener" class="btn btn-primary">
                    <i class="fa-brands fa-github" aria-hidden="true"></i> ${t.viewProjects}
                </a>` : ""}
                ${contact.number ? `<a href="https://wa.me/${contact.number}" class="btn btn-outline" target="_blank" rel="noopener">
                    <i class="fa-brands fa-whatsapp" aria-hidden="true"></i> ${t.talkToMe}
                </a>` : ""}
                <a href="/resume?lang=${lang}" class="btn btn-outline">
                    <i class="fa-solid fa-file-lines" aria-hidden="true"></i> ${t.resumeBtn}
                </a>
                <a href="/resume.pdf?lang=${lang}" class="btn btn-outline pdf-download">
                    <i class="fa-solid fa-file-pdf" aria-hidden="true"></i> ${t.downloadPdf}
                </a>
            </div>
            <div class="research-links">
                ${cv.publications?.length ? `<a href="#research">${escapeHtml(researchLabel)} <span aria-hidden="true">↓</span></a>` : ""}
                ${orcidLink(contact)}
            </div>
        </section>`;
}

function renderContactBar(lang, cv) {
  const { number, email, github } = contactFor(cv);
  return `<div class="contact-bar" data-lang="${lang}" lang="${lang}">
        ${number ? `<a href="https://wa.me/${number}" target="_blank" rel="noopener" aria-label="WhatsApp"><i class="fa-brands fa-whatsapp"></i></a>` : ""}
        ${email ? `<a href="mailto:${email}" aria-label="Email"><i class="fa-solid fa-envelope"></i></a>` : ""}
        ${github ? `<a href="${github}" target="_blank" rel="noopener" aria-label="GitHub"><i class="fa-brands fa-github"></i></a>` : ""}
        <a href="/resume.pdf?lang=${lang}" class="pdf-download" aria-label="${i18n[lang].downloadPdf}"><i class="fa-solid fa-file-pdf"></i></a>
    </div>`;
}

function renderResumeContact(cv) {
  const contact = contactFor(cv);
  return `<div class="contact">
                <span>${escapeHtml(cv.location)}</span>
                ${contact.email ? `<a href="mailto:${contact.email}">${contact.email}</a>` : ""}
                ${contact.number ? `<a href="tel:+${contact.number}">${contact.phone}</a>` : ""}
                ${contact.github ? `<a href="${contact.github}" target="_blank" rel="noopener">${contact.github.slice(8)}</a>` : ""}
                <a href="${hackerearth}" target="_blank" rel="noopener">HackerEarth</a>
                ${contact.linkedin ? `<a href="${contact.linkedin}" target="_blank" rel="noopener">${contact.linkedin.slice(8)}</a>` : ""}
                ${orcidLink(contact)}
            </div>`;
}

function renderStack(cv) {
  return cv.stack.map((tech) => `
                    <div class="tech-item">
                        <i class="fa-solid fa-code" style="margin-right:8px; color:var(--primary)"></i> ${escapeHtml(tech)}
                    </div>`).join("");
}

app.get('/', async (req, res) => {
  const [enResult, ptResult] = await Promise.all([loadCvResult('en'), loadCvResult('pt')]);
  const cvEn = enResult.cv;
  const cvPt = ptResult.cv;
  const lang = pageLanguage(req);
  const current = lang === 'pt' ? cvPt : cvEn;
  cachePublicCv(res, [enResult.source, ptResult.source]);
  res.send(`
<!DOCTYPE html>
<html lang="${lang}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${escapeHtml(current.about)}">
    <title>${escapeHtml(current.name)} | Portfolio</title>
    <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;500;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
    <style>
        ${languageStyles}
        :root { --bg: #050505; --card: #101010; --primary: #00f2ff; --text: #e0e0e0; --muted: #ababab; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background-color: var(--bg); color: var(--text); font-family: 'Space Grotesk', sans-serif; overflow-wrap: anywhere; }
        #canvas-container { position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: -1; opacity: 0.4; }
        .container { max-width: 1100px; margin: 0 auto; padding: 0 20px; position: relative; z-index: 1; }
        header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; padding: 40px 0; border-bottom: 1px solid rgba(255,255,255,0.1); }
        .logo { font-weight: 700; font-size: 1.5rem; letter-spacing: -1px; }
        .header-links { display: flex; gap: 20px; align-items: center; }
        .hero { margin: clamp(48px, 8vh, 96px) 0; display: flex; flex-direction: column; align-items: flex-start; }
        .hero p.greeting { font-family: 'JetBrains Mono', monospace; color: var(--primary); font-size: 1.2rem; margin-bottom: 20px; }
        .hero h1 { font-size: clamp(3rem, 6vw, 5rem); line-height: 1.1; margin-bottom: 20px; background: linear-gradient(90deg, #fff, #888); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
        .hero p { max-width: 700px; font-size: 1.2rem; color: var(--muted); margin-bottom: 24px; line-height: 1.6; }
        .hero .role { color: var(--primary); font-family: 'JetBrains Mono', monospace; font-size: 1rem; margin-bottom: 16px; }
        .btn-group { display: flex; gap: 20px; flex-wrap: wrap; }
        .btn { padding: 15px 30px; border-radius: 8px; text-decoration: none; font-weight: bold; transition: 0.3s; display: inline-flex; align-items: center; gap: 10px; }
        .btn-primary { background: var(--primary); color: #000; border: 2px solid var(--primary); }
        .btn-primary:hover { background: transparent; color: var(--primary); box-shadow: 0 0 20px rgba(0, 242, 255, 0.4); }
        .btn-outline { background: transparent; border: 1px solid #333; color: #fff; }
        .btn-outline:hover { border-color: var(--primary); color: var(--primary); }
        .linkedin { padding: 10px 20px; font-size: 0.9rem; }
        .lang-toggle { display: flex; gap: 8px; }
        .lang-toggle a { padding: 8px 16px; border-radius: 6px; font-size: 0.85rem; font-weight: 600; text-decoration: none; border: 1px solid #333; color: #888; transition: 0.3s; }
        .lang-toggle a[aria-current="true"], .lang-toggle a:hover { border-color: var(--primary); color: var(--primary); }
        section { margin: 100px 0; }
        .section-title { font-size: 2.5rem; margin-bottom: 40px; position: relative; display: inline-block; }
        .section-title::after { content: ''; position: absolute; left: 0; bottom: -10px; width: 60px; height: 4px; background: var(--primary); }
        .research-links { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-top: 24px; }
        .research-links a, .doi { font: 0.9rem/1.6 'JetBrains Mono', monospace; color: var(--primary); text-underline-offset: 5px; text-decoration-color: #007a80; }
        .research-links a:hover, .doi:hover { text-decoration-color: currentColor; }
        .research-links .orcid { color: var(--text); }
        .research { display: grid; grid-template-columns: 1fr 2.5fr; gap: 30px; align-items: start; margin: 0; padding: 48px 0; border-block: 1px solid #303030; }
        .publication + .publication { margin-top: 32px; border-top: 1px solid #303030; padding-top: 32px; }
        .publication .venue { font: 0.9rem/1.6 'JetBrains Mono', monospace; color: var(--primary); }
        .publication h3 { font-size: clamp(1.3rem, 2.3vw, 1.75rem); line-height: 1.25; margin: 12px 0; text-wrap: balance; }
        .publication .findings { color: var(--muted); line-height: 1.65; font-size: 1.05rem; margin-bottom: 20px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 30px; }
        .projects-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 30px; }
        .card { background: var(--card); border: 1px solid #222; padding: 30px; border-radius: 12px; transition: 0.3s; }
        .card:hover { border-color: var(--primary); transform: translateY(-5px); box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
        .card h3 { margin-bottom: 10px; font-size: 1.4rem; }
        .card .meta { color: var(--primary); font-size: 0.9rem; margin-bottom: 15px; font-family: 'JetBrains Mono', monospace; }
        .card p, .card ul { color: var(--muted); font-size: 0.95rem; line-height: 1.6; }
        .card ul { padding-left: 18px; }
        .card li { margin-bottom: 8px; }
        .project-links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
        .project-links a { color: var(--primary); font-size: 0.85rem; font-family: 'JetBrains Mono', monospace; text-decoration: none; }
        .project-links a:hover { text-decoration: underline; }
        .tech-grid { display: flex; flex-wrap: wrap; gap: 15px; }
        .tech-item { background: rgba(255,255,255,0.05); padding: 10px 20px; border-radius: 50px; border: 1px solid transparent; transition: 0.3s; }
        .tech-item:hover { border-color: var(--primary); background: rgba(0, 242, 255, 0.1); color: var(--primary); }
        .skills-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; }
        .skill-category { background: var(--card); border: 1px solid #222; padding: 25px; border-radius: 12px; }
        .skill-category strong { display: block; margin-bottom: 10px; color: var(--primary); font-family: 'JetBrains Mono', monospace; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 1px; }
        .skill-category p { color: var(--muted); font-size: 0.9rem; line-height: 1.6; margin: 0; }
        .contact-bar { position: fixed; bottom: 30px; right: 30px; background: #000; padding: 15px 25px; border-radius: 50px; border: 1px solid var(--primary); box-shadow: 0 0 30px rgba(0, 242, 255, 0.2); z-index: 100; display: flex; gap: 20px; }
        .contact-bar a { display: grid; place-items: center; width: 28px; height: 28px; color: #fff; font-size: 1.2rem; transition: 0.3s; }
        .contact-bar a:hover { color: var(--primary); transform: scale(1.2); }
        footer { text-align: center; padding: 50px 0 110px; border-top: 1px solid #222; margin-top: 100px; color: var(--muted); }
        @media (max-width: 768px) {
            header { padding: 24px 0; gap: 8px; }
            .header-links { gap: 10px; }
            .linkedin, .lang-toggle a { padding: 9px 10px; }
            .hero { margin: 40px 0; }
            .hero h1 { font-size: 2.5rem; }
            .hero p { font-size: 1.06rem; }
            .btn-group { gap: 10px; }
            .btn-group a { padding: 12px 14px; font-size: 0.9rem; }
            .research { grid-template-columns: 1fr; gap: 0; padding: 32px 0; }
            .section-title { font-size: 2rem; }
            .contact-bar { position: static; margin: 0 auto 28px; width: 90%; justify-content: space-evenly; }
            footer { padding-bottom: 26px; }
            .contact-bar a { width: 40px; height: 40px; }
            .skills-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 480px) {
            .btn-group { width: 100%; }
            .btn-group a { flex: 1 1 calc(50% - 5px); justify-content: center; padding-inline: 6px; }
        }
        @media (prefers-reduced-motion: reduce) {
            * { transition: none !important; }
            .card:hover, .contact-bar a:hover { transform: none; }
        }
    </style>
</head>
<body>
    <div id="canvas-container" aria-hidden="true"></div>

    <div class="container">
        <header>
            <div class="logo">&lt; ${escapeHtml(current.name.split(' ')[0])} /&gt;</div>
            <div class="header-links">
                ${renderLanguageToggle(lang, true)}
                ${[cvEn, cvPt].map((cv, index) => {
                  const { linkedin } = contactFor(cv);
                  return linkedin ? `<a data-lang="${index ? 'pt' : 'en'}" href="${linkedin}" rel="noopener" target="_blank" class="btn btn-outline linkedin">LinkedIn</a>` : "";
                }).join("")}
            </div>
        </header>

        ${renderHero("en", cvEn)}
        ${renderHero("pt", cvPt)}
        <div id="research">
            ${renderResearch("en", cvEn)}
            ${renderResearch("pt", cvPt)}
        </div>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.techJourney}</h2>
            <div class="grid">${renderExperienceCards(cvEn)}</div>
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.techJourney}</h2>
            <div class="grid">${renderExperienceCards(cvPt)}</div>
        </section>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.skillsTitle}</h2>
            ${renderSkillsGrid("en", cvEn)}
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.skillsTitle}</h2>
            ${renderSkillsGrid("pt", cvPt)}
        </section>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.techArsenal}</h2>
            <div class="tech-grid">${renderStack(cvEn)}</div>
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.techArsenal}</h2>
            <div class="tech-grid">${renderStack(cvPt)}</div>
        </section>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.projectsTitle}</h2>
            <div class="projects-grid">${renderProjectCards("en", cvEn)}</div>
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.projectsTitle}</h2>
            <div class="projects-grid">${renderProjectCards("pt", cvPt)}</div>
        </section>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.education}</h2>
            <div class="grid">${renderEducationCards(cvEn)}</div>
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.education}</h2>
            <div class="grid">${renderEducationCards(cvPt)}</div>
        </section>

        <section data-lang="en" lang="en">
            <h2 class="section-title">${i18n.en.certifications}</h2>
            <div class="grid">${renderCertificationCards(cvEn)}</div>
        </section>

        <section data-lang="pt" lang="pt">
            <h2 class="section-title">${i18n.pt.certifications}</h2>
            <div class="grid">${renderCertificationCards(cvPt)}</div>
        </section>

        <section>
            <h2 class="section-title" data-lang="en" lang="en">${i18n.en.languagesLabel}</h2>
            <h2 class="section-title" data-lang="pt" lang="pt">${i18n.pt.languagesLabel}</h2>
            <div class="skills-grid" style="grid-template-columns: 1fr;">
                <div class="skill-category">
                    <p data-lang="en" lang="en">${escapeHtml(cvEn.languages)}</p>
                    <p data-lang="pt" lang="pt">${escapeHtml(cvPt.languages)}</p>
                </div>
            </div>
        </section>

        <footer>
            <p data-lang="en" lang="en">&copy; ${new Date().getFullYear()} ${escapeHtml(cvEn.name)}. ${i18n.en.allRights}</p>
            <p data-lang="pt" lang="pt">&copy; ${new Date().getFullYear()} ${escapeHtml(cvPt.name)}. ${i18n.pt.allRights}</p>
        </footer>
    </div>

    ${renderContactBar("en", cvEn)}
    ${renderContactBar("pt", cvPt)}
    ${languageScript}

    <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.2/gsap.min.js"></script>
    <script>
        function animateBackground() {
            if (!window.THREE || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const container = document.getElementById('canvas-container');
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
            let renderer;
            try {
                renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
            } catch { return; }
            renderer.setSize(window.innerWidth, window.innerHeight);
            container.appendChild(renderer.domElement);
            const particlesGeometry = new THREE.BufferGeometry();
            const count = 700;
            const posArray = new Float32Array(count * 3);
            for(let i = 0; i < count * 3; i++) { posArray[i] = (Math.random() - 0.5) * 15; }
            particlesGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
            const material = new THREE.PointsMaterial({ size: 0.02, color: 0x00f2ff, transparent: true, opacity: 0.8 });
            const particlesMesh = new THREE.Points(particlesGeometry, material);
            scene.add(particlesMesh);
            camera.position.z = 3;
            function animate() {
                requestAnimationFrame(animate);
                particlesMesh.rotation.y += 0.001;
                particlesMesh.rotation.x += 0.0005;
                renderer.render(scene, camera);
            }
            animate();
            window.addEventListener('resize', () => {
                camera.aspect = window.innerWidth / window.innerHeight;
                camera.updateProjectionMatrix();
                renderer.setSize(window.innerWidth, window.innerHeight);
            });
        }
        animateBackground();
        if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const hero = document.querySelector('.hero[data-lang="' + document.documentElement.lang + '"]');
            gsap.from(hero.children, { y: 24, opacity: 0, duration: 0.5, stagger: 0.05, ease: "power3.out" });
        }
    </script>
</body>
</html>
  `);
});

app.get('/resume.pdf', async (req, res) => {
  const lang = pageLanguage(req);
  try {
    const result = await loadCvResult(lang);
    const { buffer, filename } = await buildResumePdf(lang, toPdfProfile(result.cv));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    cachePublicCv(res, [result.source]);
    res.send(buffer);
  } catch (err) {
    console.error('PDF generation failed:', err);
    if (!res.headersSent) {
      res.status(500).type('text/plain').send('Failed to generate resume PDF');
    }
  }
});

app.get('/resume', async (req, res) => {
  const [enResult, ptResult] = await Promise.all([loadCvResult('en'), loadCvResult('pt')]);
  const cvEn = enResult.cv;
  const cvPt = ptResult.cv;
  const lang = pageLanguage(req);
  const current = lang === 'pt' ? cvPt : cvEn;
  cachePublicCv(res, [enResult.source, ptResult.source]);
  res.send(`<!DOCTYPE html>
<html lang="${lang}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${escapeHtml(current.about)}">
    <title>${escapeHtml(current.name)} - Resume / Currículo</title>
    <style>
        ${languageStyles}
        :root { --bg: #ffffff; --text: #24292e; --muted: #586069; --accent: #0366d6; --border: #eaecef; --btn-bg: #f6f8fa; overflow-wrap: anywhere; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; color: var(--text); line-height: 1.6; max-width: 850px; margin: 0 auto; padding: 30px 20px; background-color: var(--bg); }
        a { color: var(--accent); text-decoration: none; }
        a:hover { text-decoration: underline; }
        .lang-toggle { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 20px; }
        .lang-toggle a { background-color: var(--btn-bg); border: 1px solid var(--border); color: var(--text); padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 14px; font-weight: 600; transition: all 0.2s; }
        .lang-toggle a:hover { background-color: var(--border); }
        .lang-toggle a[aria-current="true"] { background-color: var(--accent); color: #fff; border-color: var(--accent); }
        header { margin-bottom: 30px; }
        h1 { font-size: 32px; line-height: 1.2; margin: 0 0 10px; letter-spacing: -0.5px; }
        h2 { font-size: 18px; color: var(--muted); font-weight: 400; margin: 0 0 15px 0; }
        .contact { font-size: 14px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 12px; }
        .summary { font-size: 15px; margin-bottom: 30px; color: #24292e; }
        .publication { margin-bottom: 20px; font-size: 14px; }
        .publication .venue { color: var(--muted); margin: 0; }
        .publication h4 { font-size: 16px; line-height: 1.4; margin: 4px 0 8px; }
        .publication .findings { margin: 0 0 6px; }
        .doi, .orcid { text-decoration: underline; text-underline-offset: 3px; }
        h3 { font-size: 16px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 1px solid var(--border); padding-bottom: 8px; margin-top: 35px; margin-bottom: 20px; }
        .job { margin-bottom: 25px; }
        .job-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; gap: 12px; }
        .job-title { font-weight: 600; font-size: 16px; }
        .job-meta { font-size: 14px; color: var(--muted); text-align: right; }
        .job-details { margin: 0; padding-left: 20px; font-size: 14px; color: #24292e; }
        .job-details li { margin-bottom: 8px; }
        .project-copy { margin: 0; font-size: 14px; color: #24292e; }
        .project-links { margin: 8px 0 0 0; font-size: 13px; }
        .skills-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; font-size: 14px; }
        .skill-category strong { display: block; margin-bottom: 5px; color: var(--text); }
        .skill-category p { margin: 0; color: var(--muted); }
        .skill-tags { display: flex; flex-wrap: wrap; gap: 8px; }
        .skill-tags span { background: var(--btn-bg); border: 1px solid var(--border); border-radius: 999px; padding: 4px 10px; font-size: 13px; color: var(--muted); }
        .back-link { font-size: 14px; }
        .actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
        @media (max-width: 600px) { .job-header { flex-direction: column; gap: 2px; } .skills-grid { grid-template-columns: 1fr; } .job-meta { text-align: left; } }
        @media print {
            .actions, .back-link, .lang-toggle { display: none !important; }
            .publication, .skill-category, .job-details li { break-inside: avoid; }
            h3, .job-header { break-after: avoid; }
        }
    </style>
</head>
<body>
    <div class="actions">
        <a class="back-link" data-lang="en" href="/?lang=en">&larr; ${i18n.en.backToPortfolio}</a>
        <a class="back-link" data-lang="pt" href="/?lang=pt">&larr; ${i18n.pt.backToPortfolio}</a>
        <a class="back-link pdf-download" data-lang="en" href="/resume.pdf?lang=en">${i18n.en.downloadPdf}</a>
        <a class="back-link pdf-download" data-lang="pt" href="/resume.pdf?lang=pt">${i18n.pt.downloadPdf}</a>
    </div>

    ${renderLanguageToggle(lang)}
    ${languageScript}
    <div class="lang-en" data-lang="en" lang="en">
        <header>
            <h1>${escapeHtml(cvEn.name)}</h1>
            <h2>${escapeHtml(cvEn.title)}</h2>
            ${renderResumeContact(cvEn)}
        </header>
        <div class="summary"><p>${escapeHtml(cvEn.about)}</p></div>
        ${renderResearch("en", cvEn, true)}
        <section>
            <h3>Skills</h3>
            <div class="skill-tags">${cvEn.stack.map((skill) => `<span>${escapeHtml(skill)}</span>`).join("")}</div>
        </section>
        <section>
            <h3>Professional Experience</h3>
            ${renderResumeJobs(cvEn)}
        </section>
        <section>
            <h3>Education</h3>
            ${renderResumeEducation(cvEn)}
        </section>
        <section>
            <h3>Certifications</h3>
            ${renderResumeCertifications(cvEn)}
        </section>
        <section>
            <h3>Relevant Projects</h3>
            ${renderResumeProjects("en", cvEn)}
        </section>
        <section>
            <h3>Technical Skills</h3>
            ${renderSkillsGrid("en", cvEn)}
        </section>
        <section>
            <h3>Languages</h3>
            <div class="skills-grid" style="grid-template-columns: 1fr;"><div class="skill-category"><p>${escapeHtml(cvEn.languages)}</p></div></div>
        </section>
    </div>

    <div class="lang-pt" data-lang="pt" lang="pt">
        <header>
            <h1>${escapeHtml(cvPt.name)}</h1>
            <h2>${escapeHtml(cvPt.title)}</h2>
            ${renderResumeContact(cvPt)}
        </header>
        <div class="summary"><p>${escapeHtml(cvPt.about)}</p></div>
        ${renderResearch("pt", cvPt, true)}
        <section>
            <h3>Competências</h3>
            <div class="skill-tags">${cvPt.stack.map((skill) => `<span>${escapeHtml(skill)}</span>`).join("")}</div>
        </section>
        <section>
            <h3>Experiência Profissional</h3>
            ${renderResumeJobs(cvPt)}
        </section>
        <section>
            <h3>Formação Acadêmica</h3>
            ${renderResumeEducation(cvPt)}
        </section>
        <section>
            <h3>Certificações</h3>
            ${renderResumeCertifications(cvPt)}
        </section>
        <section>
            <h3>Projetos Relevantes</h3>
            ${renderResumeProjects("pt", cvPt)}
        </section>
        <section>
            <h3>Habilidades Técnicas</h3>
            ${renderSkillsGrid("pt", cvPt)}
        </section>
        <section>
            <h3>Idiomas</h3>
            <div class="skills-grid" style="grid-template-columns: 1fr;"><div class="skill-category"><p>${escapeHtml(cvPt.languages)}</p></div></div>
        </section>
    </div>
</body>
</html>`);
});

module.exports = app;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  });
}
