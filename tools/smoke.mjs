// 画面なしの Chrome で、スマホと PC の大きさで通しで操作してスクリーンショットを撮る。
//   npm run build && npm run smoke -- <画像の保存先>
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const out = resolve(process.argv[2] ?? join(tmpdir(), 'kobun-shots'));
mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = createServer((q, s) => {
  const p = join(dist, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  try {
    if (!p.startsWith(dist)) throw 0;
    s.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
  } catch {
    s.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--mute-audio', '--no-first-run', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'kobun-chrome-'))}`, 'about:blank']);
const limit = setTimeout(() => done(new Error('60秒で終わらなかった')), 60000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log(ok ? 'OK  ' : 'NG  ', name, extra);
};
function done(err) {
  clearTimeout(limit);
  if (err) console.error(err);
  chrome.kill();
  server.close();
  process.exit(err || failed ? 1 : 0);
}

try {
  const port = await new Promise((r) => {
    let buf = '';
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = /127\.0\.0\.1:(\d+)\//.exec(buf);
      if (m) r(m[1]);
    });
  });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const wait = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) wait.get(d.id)?.(d.result ?? d);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((r) => (wait.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
  const click = (sel) => ev(`document.querySelector('${sel}').click()`);
  const text = (sel) => ev(`document.querySelector('${sel}').textContent`);
  const visible = (i) => ev(`!document.getElementById('${i}').hidden`);
  const shot = async (n) => writeFileSync(join(out, n + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const size = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const fits = () => ev(`document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight`);
  // 空いているマスの正解を、図鑑と同じデータを使わずに画面から確かめられないので、正解が出るまで順に押す
  const solveBlank = () => ev(`(()=>{const n=document.querySelectorAll('.cell.blank').length;for(const b of document.querySelectorAll('#choices button')){if(!b.disabled){b.click();if(document.querySelectorAll('.cell.blank').length<n)return true}}return false})()`);
  const solveRound = async () => {
    for (let i = 0; i < 20 && (await ev(`!document.getElementById('choices').hidden`)); i++) await solveBlank();
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await size(375, 667, true); // 小さめのスマホ
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await sleep(700);
  await shot('1-home');
  check('最初はにがて直しを始められない', await ev(`document.getElementById('reviewBtn').disabled`));

  await click('#startBtn');
  check('穴うめは3マス', (await ev(`document.querySelectorAll('.cell.blank').length`)) === 3);
  check('選択肢は4つ', (await ev(`document.querySelectorAll('#choices button').length`)) === 4);
  await shot('2-play');
  for (let i = 0; i < 5; i++) {
    await solveRound();
    if (i === 0) await shot('3-cleared');
    await click('#nextBtn');
  }
  check('5つの表で結果が出る', await visible('result'), await text('#score'));
  await shot('4-result');

  await click('#homeBtn');
  await click('#levels button[data-partial="0"]');
  await click('#zukanBtn');
  check('図鑑に19の表がある', (await ev(`document.querySelectorAll('.card').length`)) === 19);
  await shot('5-zukan');
  await click('.card[data-id="shiku"]');
  check('詳細は上から表示される', (await ev(`document.getElementById('detail').scrollTop`)) === 0);
  await shot('6-detail');
  await click('#dStart');
  check('形容詞は12マス', (await ev(`document.querySelectorAll('.cell.blank').length`)) === 12);
  check('12マスの出題が小さいスマホに収まる', await fits(), await ev(`document.documentElement.scrollHeight + 'px'`));
  await shot('7-shiku');
  // PC：数字キーで答える
  await size(1280, 800, false);
  const before = await ev(`document.querySelectorAll('.cell.blank, #choices button:disabled').length`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: '1', code: 'Digit1', text: '1' });
  check('数字キーで答えられる', (await ev(`document.querySelectorAll('.cell.blank, #choices button:disabled').length`)) !== before);
  await shot('8-pc');
  check('エラーが出ない', errors.length === 0, errors.join('\n'));
  done();
} catch (e) {
  done(e);
}
