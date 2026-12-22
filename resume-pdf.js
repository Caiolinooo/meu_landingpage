const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");

const MARGIN = 40;
const BOTTOM = 56;
const ENTRY_GAP = 7;
const SECTION_GAP = 12;
const ACCENT = "#006778";
const NAVY = "#102b45";
const MUTED = "#455c70";
const TEXT = "#253c4e";

function resolveFontFile(fileName) {
  const candidates = [
    path.join(__dirname, "fonts", fileName),
    path.join(__dirname, "api", "fonts", fileName),
    path.join(process.cwd(), "fonts", fileName),
    path.join(process.cwd(), "api", "fonts", fileName),
    path.join(__dirname, "..", "fonts", fileName)
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Font file not found: ${fileName}`);
}

function loadFont(fileName) {
  return fs.readFileSync(resolveFontFile(fileName));
}

function safeWebLink(value) {
  if (!URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.protocol === "https:" && !url.username && !url.password) return url.href;
}

function writeResume(doc, lang, profile, fonts) {
  const isPT = lang === "pt";
  const width = doc.page.width - MARGIN * 2;
  const contact = profile.contact || {};
  const local = (item, key) => item[key + (isPT ? "PT" : "EN")];
  const joined = (...fields) => fields.filter(Boolean).join("  ·  ");
  doc.registerFont("Regular", fonts.regular).registerFont("Bold", fonts.bold);

  // Measure the same wrapped text we draw, so a section label travels with its
  // first entry, and a project, publication or bullet never breaks mid-paragraph.
  function line(text, { size = 9, bold = false, color = TEXT, gap = 0, bullet = false, link, heading = false } = {}) {
    const font = bold ? "Bold" : "Regular";
    const indent = bullet ? 12 : 0;
    const options = { width: width - indent, lineGap: 1.3, link };
    if (heading) options.characterSpacing = 0.8;
    const height = doc.font(font).fontSize(size).heightOfString(text, options);
    return {
      height: height + gap,
      draw() {
        if (bullet) doc.circle(MARGIN + 3, doc.y + 5, 1.25).fill(ACCENT);
        doc.font(font).fontSize(size).fillColor(color).text(text, MARGIN + indent, doc.y, options);
        if (heading) {
          const y = doc.y + 2;
          doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).strokeColor("#cbd9e0").lineWidth(0.7).stroke();
        }
        doc.y += gap;
      }
    };
  }

  const title = text => line(text, { bold: true, size: 10.2, color: NAVY, gap: 1 });
  const meta = text => line(text, { size: 8.7, color: MUTED, gap: 2 });
  const linkLine = (text, link) => line(text, { size: 8.8, color: ACCENT, link });

  // Keep short titles and their dates on one row. Let either field wrap
  // naturally on its own line when the translated text needs more room.
  function entryTitle(label, detail) {
    const labelWidth = doc.font("Bold").fontSize(10.2).widthOfString(label);
    const detailWidth = doc.font("Regular").fontSize(8.7).widthOfString(detail);
    if (labelWidth + detailWidth + 16 > width || /[\r\n]/.test(label + detail)) {
      return [title(label), meta(detail)];
    }
    const row = title(label);
    return [{
      height: row.height + 2,
      draw() {
        const y = doc.y;
        row.draw();
        const nextY = doc.y;
        doc.font("Regular").fontSize(8.7).fillColor(MUTED)
          .text(detail, MARGIN + width - detailWidth, y + 1, { lineBreak: false });
        doc.y = nextY + 2;
      }
    }];
  }

  const bottom = doc.page.height - BOTTOM;
  const heightOf = rows => rows.reduce((sum, row) => sum + row.height, 0);

  function block(lines, gap = ENTRY_GAP) {
    if (doc.y > MARGIN && doc.y + gap + heightOf(lines) > bottom) doc.addPage();
    if (doc.y > MARGIN) doc.y += gap;
    for (const item of lines) {
      if (doc.y > MARGIN && doc.y + item.height > bottom) doc.addPage();
      item.draw();
    }
  }

  function section(label, entries) {
    if (!entries.length) return;
    const heading = line(label.toUpperCase(), { heading: true, size: 10, bold: true, color: ACCENT, gap: 8 });
    const height = heading.height + (entries.length - 1) * ENTRY_GAP
      + entries.reduce((sum, entry) => sum + heightOf(entry), 0);
    // Keep short lists such as education and certifications on one page.
    if (height < (bottom - MARGIN) / 4 && doc.y + SECTION_GAP + height > bottom) doc.addPage();
    block([heading, ...entries[0]], SECTION_GAP);
    for (const entry of entries.slice(1)) block(entry);
  }

  function contactRow(entries) {
    const fields = entries.filter(([label]) => label);
    doc.font("Regular").fontSize(8.7);
    fields.forEach(([label, link], i) => {
      if (i) doc.fillColor(MUTED).text("   ·   ", { continued: true, link: null });
      doc.fillColor(link ? ACCENT : MUTED).text(label, {
        continued: i < fields.length - 1, lineGap: 2, link: link || null
      });
    });
  }

  line(profile.name, { size: 21, bold: true, color: NAVY, gap: 2 }).draw();
  line(local(profile, "title"), { size: 10.4, color: TEXT, gap: 5 }).draw();
  const email = contact.email || profile.email;
  contactRow([
    [contact.location || local(profile, "location")],
    [email, "mailto:" + email],
    [contact.phone, "tel:" + contact.phone?.replace(/[^+\d]/g, "")]
  ]);
  const orcid = contact.orcid;
  contactRow([
    [orcid && "ORCID " + orcid, "https://orcid.org/" + orcid],
    ...[contact.github, contact.linkedin].map(safeWebLink).filter(Boolean)
      .map(url => [url.replace(/^https:\/\/(www\.)?/, ""), url])
  ]);
  block([line(local(profile, "about"), { size: 10 })], 12);

  section(isPT ? "Pesquisa e publicações" : "Research and publications", (profile.publications || []).map(paper => [
    line(paper.title, { size: 10.6, bold: true, color: NAVY, gap: 3 }),
    meta(paper.meta),
    ...(paper.description ? [line(paper.description, { size: 9.5, gap: 3 })] : []),
    ...(paper.doi ? [linkLine("DOI " + paper.doi, "https://doi.org/" + paper.doi)] : [])
  ]));

  section(isPT ? "Competências" : "Skills", [[line(profile.stack.join(" · "), { size: 9.5 })]]);

  section(isPT ? "Experiência profissional" : "Professional experience", profile.experience.map(job => [
    ...entryTitle(local(job, "role"), joined(job.company, local(job, "location"), local(job, "period"))),
    ...local(job, "bullets").map(text => line(text, { bullet: true, gap: 2 }))
  ]));

  section(isPT ? "Formação acadêmica" : "Education", profile.education.map(item =>
    entryTitle(local(item, "course"), joined(item.school, local(item, "period")))
  ));

  section(isPT ? "Certificações" : "Certifications", profile.certifications.map(item =>
    entryTitle(item.name, joined(item.issuer, local(item, "date"), item.credentialId && "ID " + item.credentialId))
  ));

  section(isPT ? "Projetos relevantes" : "Relevant projects", profile.projects.map(project => [
    ...entryTitle(project.name, project.stack),
    line(local(project, "desc"), { gap: 2 }),
    ...(safeWebLink(project.url || project.demo) ? [linkLine(project.url || project.demo, project.url || project.demo)] : [])
  ]));

  const skills = profile.skillGroups?.length ? profile.skillGroups : [
    { cat: isPT ? "IA & LLMs" : "AI & LLM Engineering", items: local(profile.skills, "ai") },
    { cat: "Backend & APIs", items: local(profile.skills, "backend") },
    { cat: "Cloud & DevOps", items: local(profile.skills, "cloud") },
    { cat: isPT ? "Bancos de dados" : "Databases", items: local(profile.skills, "db") },
    { cat: isPT ? "Governança, segurança e conformidade" : "Governance, security and compliance", items: local(profile.skills, "systems") }
  ];
  section(isPT ? "Habilidades técnicas" : "Technical skills", skills.map(group => [
    title(group.cat), line(group.items)
  ]));
  section(isPT ? "Idiomas" : "Languages", [[line(profile.languages[isPT ? "pt" : "en"])]]);

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 34;
    doc.moveTo(MARGIN, y - 7).lineTo(MARGIN + width, y - 7).strokeColor("#cbd9e0").lineWidth(0.7).stroke();
    doc.font("Regular").fontSize(8).fillColor(MUTED);
    doc.text(profile.name, MARGIN, y, { lineBreak: false });
    const number = (i + 1) + " / " + count;
    doc.text(number, MARGIN + width - doc.widthOfString(number), y, { lineBreak: false });
  }
}

function buildResumePdf(lang, profile) {
  const isPT = lang === "pt";
  const filename = isPT
    ? "Caio_Valerio_Goulart_Correia_Curriculo.pdf"
    : "Caio_Valerio_Goulart_Correia_Resume.pdf";

  const fonts = {
    regular: loadFont("DejaVuSans.ttf"),
    bold: loadFont("DejaVuSans-Bold.ttf")
  };

  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({
      size: "A4",
      bufferPages: true,
      margins: { top: MARGIN, right: MARGIN, bottom: BOTTOM, left: MARGIN },
      font: fonts.regular,
      info: {
        Title: `${profile.name} - ${isPT ? "Currículo" : "Resume"}`,
        Author: profile.name
      }
    });

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve({ buffer: Buffer.concat(chunks), filename }));
    doc.on("error", reject);

    try {
      writeResume(doc, lang, profile, fonts);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { buildResumePdf };
