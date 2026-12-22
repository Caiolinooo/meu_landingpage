const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const source = require("./cv-source");

test("portfolio and résumé use the same localized public CV", async (t) => {
  const cvs = {};
  for (const lang of ["en", "pt"]) {
    const cv = structuredClone(source.fallbackFor(lang));
    cv.contact = {
      orcid: "0009-0000-5431-6607",
      email: "test@example.org",
      phone: "+55 11 90000-0000",
      github: "https://github.com/example",
      linkedin: "https://www.linkedin.com/in/example"
    };
    cv.publications = [{
      title: "Research <A & B>",
      meta: "ScienceOpen Preprints",
      doi: "10.14293/PR2199.005031.v1",
      description: lang === "pt" ? "Busca vetorial" : "Vector search"
    }];
    cv.skillGroups = [{ cat: "Research & development", items: "FAISS + PyTorch" }];
    cv.projects = [{ name: "Demo only", desc: "Example", stack: "Python", demo: "https://example.org/demo" }];
    cvs[lang] = cv;
  }
  // Only the page renderer is under test. Never contact a production editor.
  t.mock.method(source, "loadCvResult", async lang => ({ cv: cvs[lang], source: "remote" }));
  const server = require("./server").listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;

  for (const route of ["/", "/resume"]) {
    const response = await fetch(base + route + "?lang=pt");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, s-maxage=60, stale-while-revalidate=60");
    const html = await response.text();
    for (const value of [
      '<html lang="pt">', 'href="/resume.pdf?lang=pt"',
      'href="https://orcid.org/0009-0000-5431-6607"',
      'href="https://doi.org/10.14293/PR2199.005031.v1"',
      'href="https://github.com/example"', 'href="mailto:test@example.org"',
      "Research &lt;A &amp; B&gt;", "Busca vetorial", "Vector search",
      "Research &amp; development", "FAISS + PyTorch", 'href="https://example.org/demo"',
      route === "/" ? 'href="/resume?lang=pt"' : 'href="/?lang=pt"'
    ]) assert.ok(html.includes(value), route + " missing " + value);
    assert.ok(!html.includes(">View code</a>") && !html.includes(">Ver código</a>"));
  }

  for (const [lang, cv] of Object.entries(cvs)) {
    cv.contact.orcid = '"><script>alert(1)</script>';
    cv.contact.linkedin = "javascript:alert(1)";
    cv.publications[0].doi = '10.1234/"><script>alert(1)</script>';
    cv.publications[0].description = "<script>alert(2)</script>";
    const legacy = await fetch(base + "/public/" + lang.toUpperCase() + "-Resume_Caio_Correia.pdf", { redirect: "manual" });
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.get("location"), "/resume.pdf?lang=" + lang);
  }
  for (const route of ["/", "/resume"]) {
    const html = await (await fetch(base + route)).text();
    assert.ok(html.includes("&lt;script&gt;alert(2)&lt;/script&gt;"));
    assert.ok(!/orcid\.org|doi\.org|javascript:alert|<script>alert/.test(html));
  }
  for (const cv of Object.values(cvs)) {
    cv.publications = [];
    delete cv.skillGroups;
  }
  for (const route of ["/", "/resume"]) {
    const html = await (await fetch(base + route)).text();
    assert.ok(!html.includes('class="research"'));
    assert.ok(!html.includes('href="#research"'));
    assert.ok(html.includes("AI &amp; LLM Engineering"));
  }
});
