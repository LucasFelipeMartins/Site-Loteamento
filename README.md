# Reserva Serena — página de vendas de loteamento

Site estático (HTML + CSS + JS puro), sem build. Projeto das arquitetas Kamylle Frazão,
Maria Eduarda e Ana Vitória. Lotes, quadras e quadro de áreas são reais; nome do
empreendimento, localização e telefone ainda são provisórios.

## Estrutura

```
public/            ← tudo o que vai para a Vercel
  index.html
  css/style.css
  js/data.js       ← DADOS REAIS: quadro de áreas, lotes por quadra (área e uso) e implantação
  js/scene.js      ← animação da maquete, desenhada em tempo real no <canvas>
  js/main.js       ← scroll, flipbook, mapa de lotes, planta do projeto, quadro de áreas, formulário
  assets/implantacao.jpg ← planta de implantação real do projeto
  assets/favicon.svg
source/            ← não vai para o deploy
  video.mp4            vídeo de referência (prévia iStock, com marca d'água)
  frames-istock/       quadros extraídos desse vídeo (versão antiga do site)
tools/
  extract-frames.mjs  ← extrai quadros de um vídeo (sem dependências)
  serve.mjs           ← servidor local
vercel.json
```

## A animação

A abertura, o flipbook e a faixa com a citação usam a mesma cena (`js/scene.js`):
uma maquete do loteamento que se constrói conforme o progresso `p` vai de 0 a 1:

| p          | etapa                                      |
|------------|--------------------------------------------|
| 0 – 0,2    | prancheta, curvas de nível                 |
| 0,1 – 0,4  | traçado das ruas a nanquim                 |
| 0,27 – 0,5 | lotes, rótulos das quadras                 |
| 0,3 – 0,66 | a câmera sai da planta e inclina para 3D   |
| 0,42 – 0,6 | áreas verdes, lago, árvores                |
| 0,55 – 0,95| casas sobem (fundação → paredes → telhado) |

Ela é desenhada pelo navegador em cada quadro (cerca de 4 ms num notebook), por isso
fica nítida em qualquer tela e não há imagens para baixar.

## Rodar localmente

```
node tools/serve.mjs
```

Abra http://localhost:5173.

## Usar um vídeo de verdade (ex.: versão licenciada em HD)

A versão do site com quadros de vídeo está no commit `acb13eb`. Para gerar quadros novos:

1. Coloque o vídeo em `source/video.mp4`.
2. Rode `node tools/extract-frames.mjs source/video.mp4 24 1920`.
3. Abra http://localhost:4599 no Chrome/Edge e espere "Concluído" (os quadros vão para `public/frames`).

## Deploy na Vercel

- Pelo painel: importe o repositório do GitHub em "Add New Project". O `vercel.json` já define
  `public/` como pasta de saída; não há build. Cada push no `main` publica de novo.
- Pela CLI (no PowerShell use `npx.cmd`): `npx.cmd vercel login` e depois `npx.cmd vercel --prod`.
