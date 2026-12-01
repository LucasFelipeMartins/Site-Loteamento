// Extrator de frames sem dependências.
// Uso:  node tools/extract-frames.mjs [video] [fps] [largura]
// Depois abra http://localhost:4599 num navegador Chromium: a página decodifica
// o vídeo, desenha cada frame num <canvas> e envia o WebP para cá, que salva em
// public/frames/frame_0001.webp ... e gera public/frames/manifest.json.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const video = path.resolve(root, process.argv[2] || 'source/video.mp4');
const FPS = Number(process.argv[3] || 24);
const WIDTH = Number(process.argv[4] || 1280);
const outDir = path.join(root, 'public', 'frames');
const PORT = 4599;

fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/^frame_\d+\.(webp|jpg)$/.test(f)) fs.unlinkSync(path.join(outDir, f));

const page = `<!doctype html><meta charset="utf-8"><title>Extraindo frames</title>
<body style="font:14px system-ui;margin:24px">
<p id="s">Preparando…</p><canvas id="c" style="max-width:480px;border:1px solid #ccc"></canvas>
<script>
const FPS=${FPS}, W=${WIDTH};
const s=document.getElementById('s'), c=document.getElementById('c'), ctx=c.getContext('2d');
const v=document.createElement('video'); v.src='/video'; v.muted=true; v.preload='auto';
const seek=t=>new Promise(r=>{v.onseeked=()=>r(); v.currentTime=t;});
v.addEventListener('loadeddata', async ()=>{
  const scale=Math.min(1, W/v.videoWidth);
  c.width=Math.round(v.videoWidth*scale); c.height=Math.round(v.videoHeight*scale);
  const total=Math.floor(v.duration*FPS);
  for(let i=0;i<total;i++){
    await seek(Math.min(v.duration-0.001, i/FPS + 0.5/FPS));
    ctx.drawImage(v,0,0,c.width,c.height);
    const blob=await new Promise(r=>c.toBlob(r,'image/webp',0.82));
    await fetch('/frame?i='+(i+1),{method:'POST',body:blob});
    s.textContent='Frame '+(i+1)+' / '+total;
  }
  await fetch('/done',{method:'POST',body:JSON.stringify({count:total,width:c.width,height:c.height,fps:FPS,duration:v.duration,source:{width:v.videoWidth,height:v.videoHeight}})});
  s.textContent='Concluído: '+total+' frames';
  document.title='DONE '+total;
},{once:true});
</script>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  if (req.method === 'GET' && url.pathname === '/video') {
    const stat = fs.statSync(video);
    const range = req.headers.range;
    if (range) {
      const [a, b] = range.replace('bytes=', '').split('-');
      const start = Number(a), end = b ? Number(b) : stat.size - 1;
      res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1 });
      return fs.createReadStream(video, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': stat.size });
    return fs.createReadStream(video).pipe(res);
  }
  if (req.method === 'POST') {
    const chunks = [];
    req.on('data', d => chunks.push(d));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (url.pathname === '/frame') {
        const i = String(Number(url.searchParams.get('i'))).padStart(4, '0');
        fs.writeFileSync(path.join(outDir, `frame_${i}.webp`), body);
      } else if (url.pathname === '/done') {
        const meta = JSON.parse(body.toString());
        fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ ...meta, pattern: 'frame_{i}.webp', pad: 4 }, null, 2));
        console.log('Concluído:', meta);
        setTimeout(() => process.exit(0), 300);
      }
      res.end('ok');
    });
    return;
  }
  res.writeHead(404).end();
});
server.listen(PORT, () => console.log(`Abra http://localhost:${PORT} (vídeo: ${video}, ${FPS} fps, largura máx ${WIDTH}px)`));
