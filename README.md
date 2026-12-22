# landingpage.caiodev.app

Landing page e currículo de Caio Valerio Goulart Correia.

Versão atual: **1.2.0**

## Rotas

- `/` — landing (PT/EN)
- `/resume` — currículo (PT/EN)
- `/resume.pdf?lang=pt` ou `?lang=en` — PDF gerado a partir dos mesmos dados

Os dados do currículo vêm de `https://cveditor.caiodev.app/api/cv?lang=pt|en`. Se a resposta falhar, estourar 5s ou vier com schema inválido, o servidor usa `data/cv.pt.json` e `data/cv.en.json`.

Este app é Express 5, não Next.js. Não há ISR. Resposta 200 de `/`, `/resume` e `/resume.pdf` usa `Cache-Control: public, s-maxage=60, stale-while-revalidate=60` só quando o CV veio do editor. Se a página usa o JSON local, o header é `public, s-maxage=60`. Erro não é cacheado. Não há deploy hook, cron nem rebuild automático.

O editor é a fonte dos contatos, do ORCID, do resumo, das experiências, da formação, das certificações, dos idiomas, dos grupos de habilidades e das publicações com DOI. O catálogo de projetos fica em `data/cv.*.json`. As respostas antigas sem os novos campos recebem os dados locais correspondentes. Uma lista vazia de publicações remove a seção.

Os links aceitam `?lang=pt` e `?lang=en`. O idioma padrão é inglês. Os endereços antigos em `/public/PT-Resume_Caio_Correia.pdf` e `/public/EN-Resume_Caio_Correia.pdf` redirecionam para a geração dinâmica.

## Scripts

- `npm start` — sobe o servidor Express na porta 3000

- `npm test` — valida os dados, as cópias locais, a renderização e as rotas com o editor simulado.
- Para testar com o editor local, use `CV_ENDPOINT=http://127.0.0.1:3001/api/cv npm start` e execute o editor na porta 3001.
