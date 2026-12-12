// npm run setup: locks a GitHub key with your family word and writes docs/login.json.
// The key is only sent to GitHub, to check that it works. Run again to renew the
// key or change the word, then commit and push docs/login.json.
import { createInterface } from 'node:readline';
import { writeFile } from 'node:fs/promises';
import { seal } from '../docs/login.js';

function ask(question, hidden = false) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, answer => { rl.close(); if (hidden) console.log(); resolve(answer.trim()); });
    if (hidden) rl._writeToOutput = () => {};
  });
}

const repo = process.argv[2];
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) {
  console.error('Say which private repo holds the list: npm run setup -- <owner>/shopping-list-data');
  process.exit(1);
}

const token = await ask('Paste the GitHub key (it stays invisible), then press Enter: ', true);
const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'shopping-list-setup' };
const res = await fetch(`https://api.github.com/repos/${repo}`, { headers });
if (!res.ok) {
  console.error(`GitHub answered ${res.status}: the key is wrong, or it has no access to ${repo}.`);
  process.exit(1);
}
const info = await res.json();
if (!info.private) {
  console.error(`${repo} is public, so anyone could read the list. Make it private first.`);
  process.exit(1);
}
// Prove that the key may write, not only read.
const put = await fetch(`https://api.github.com/repos/${repo}/contents/setup-check.txt`, { headers });
const sha = put.ok ? (await put.json()).sha : undefined;
const write = await fetch(`https://api.github.com/repos/${repo}/contents/setup-check.txt`, {
  method: 'PUT', headers, body: JSON.stringify({ message: 'Setup check', sha, content: Buffer.from(new Date().toISOString()).toString('base64') }),
});
if (!write.ok) {
  console.error(`The key can read ${repo} but not save to it. Give it "Contents: Read and write".`);
  process.exit(1);
}

let word = '';
while (word.length < 6) word = await ask('Choose the family word (at least 6 characters, easy to remember): ');
await writeFile(new URL('../docs/login.json', import.meta.url), JSON.stringify({ repo, ...(await seal(token, word)) }, null, 2) + '\n');
console.log('Done: docs/login.json is written. Commit and push it, and the page is ready.');
