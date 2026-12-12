// Local test server: serves docs/ and plays the part of GitHub's file storage,
// in memory. Nothing here touches the real list. The local family word is "test".
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seal } from '../docs/login.js';

const ROOT = fileURLToPath(new URL('../docs/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const TOKEN = 'local-test-key';

export async function startDev(port = 0) {
  const files = new Map(); // path -> {sha, content}
  const login = { repo: 'local/data', ...(await seal(TOKEN, 'test')) };
  let n = 0;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, body = '', headers = {}) => { res.writeHead(status, headers); res.end(body); };
    const json = (status, data, headers) => send(status, JSON.stringify(data), { 'content-type': 'application/json', ...headers });

    const api = url.pathname.match(/^\/fake-github\/repos\/local\/data\/contents\/(.+)$/);
    if (api) {
      if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(401, { message: 'Bad credentials' });
      const file = files.get(api[1]);
      if (req.method === 'PUT') {
        let text = '';
        for await (const chunk of req) text += chunk;
        const body = JSON.parse(text);
        if (file && !body.sha) return json(422, { message: 'sha missing' });
        if (body.sha !== file?.sha) return json(409, { message: 'sha does not match' });
        const saved = { sha: 'sha' + ++n, content: body.content };
        files.set(api[1], saved);
        return json(200, { content: { sha: saved.sha } });
      }
      if (!file) return json(404, { message: 'Not Found' });
      if (req.headers['if-none-match'] === file.sha) return send(304);
      if (req.headers.accept?.includes('raw')) return send(200, Buffer.from(file.content, 'base64'));
      return json(200, file, { etag: file.sha });
    }

    if (url.pathname === '/login.json') return json(200, { ...login, api: `http://${req.headers.host}/fake-github` });
    const path = normalize(url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname));
    try {
      send(200, await readFile(join(ROOT, path)), { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    } catch { send(404, 'Not found'); }
  });
  await new Promise(done => server.listen(port, done));
  const origin = `http://localhost:${server.address().port}`;
  return { origin, server, files, login: { api: origin + '/fake-github', repo: 'local/data', token: TOKEN } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { origin } = await startDev(8787);
  console.log(`${origin}  (family word: test)`);
}
