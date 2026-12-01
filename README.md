# Reserva Serena — página de vendas de loteamento

Site estático (HTML + CSS + JS puro), sem build. Todos os dados são fictícios.

## Estrutura

```
public/            ← tudo o que vai para a Vercel
  index.html
  css/style.css
  js/main.js       ← sequência de frames por scroll, flipbook, mapa de lotes, simulador, formulário
  frames/          ← 192 frames .webp extraídos do vídeo + manifest.json
  assets/favicon.svg
source/video.mp4   ← vídeo original (não vai para o deploy)
tools/
  extract-frames.mjs  ← extrai frames de um vídeo (sem dependências)
  serve.mjs           ← servidor local
vercel.json
```

## Rodar localmente

```
node tools/serve.mjs
```

Abra http://localhost:5173.

## Trocar o vídeo (ex.: versão licenciada, sem marca d'água)

1. Substitua `source/video.mp4`.
2. Rode `node tools/extract-frames.mjs source/video.mp4 24 1280` (24 fps, largura máx. 1280 px).
3. Abra http://localhost:4599 no Chrome/Edge e espere "Concluído".
4. Se o número de frames mudar, ajuste `FRAME_COUNT` no topo de `public/js/main.js`
   (o valor está em `public/frames/manifest.json`).

## Deploy na Vercel

- Pelo painel: suba a pasta para um repositório no GitHub → "Add New Project" na Vercel →
  importe o repositório. O `vercel.json` já define `public/` como pasta de saída; não há build.
- Pela CLI: `npx vercel` (pré-visualização) e `npx vercel --prod` (produção) na raiz do projeto.
