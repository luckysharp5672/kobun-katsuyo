import './style.css';
import { FORMS, TABLES, tableById, type Table, type Word } from './data';
import * as quiz from './quiz';
import { chant, note, setSound, sfx } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function load<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(`kobun-katsuyo/${key}`) ?? '{}') };
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(`kobun-katsuyo/${key}`, JSON.stringify(value));
  } catch {
    /* 保存できない設定のブラウザでも遊べるようにする */
  }
}

const stats = load<quiz.Stats>('stats', {});
const settings = load('settings', { partial: true, sound: true });
setSound(settings.sound);

interface Session {
  rounds: quiz.Round[];
  make: () => quiz.Round[];
  index: number;
  blank: number;
  combo: number;
  best: number;
  correct: number;
  total: number;
  missed: Set<string>;
  failed: boolean;
  started: number;
}
let s: Session;

function show(id: 'home' | 'play' | 'result' | 'zukan'): void {
  for (const m of document.querySelectorAll('main')) m.hidden = m.id !== id;
  window.scrollTo(0, 0);
}

function home(): void {
  const weak = quiz.weakCount(stats);
  $<HTMLButtonElement>('reviewBtn').disabled = !weak;
  $('reviewBtn').textContent = weak ? `にがて直し（${weak}マス）` : 'にがて直し（まだありません）';
  for (const b of $('levels').querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.dataset.partial === '1') === settings.partial));
  $<HTMLInputElement>('sound').checked = settings.sound;
  show('home');
}

function start(make: () => quiz.Round[]): void {
  const rounds = make();
  if (!rounds.length) return home();
  s = { rounds, make, index: 0, blank: 0, combo: 0, best: 0, correct: 0, total: 0, missed: new Set(), failed: false, started: Date.now() };
  show('play');
  renderRound();
}

/** 表を作る。fill がマスの中身を決める */
function buildGrid(el: HTMLElement, table: Table, fill: (td: HTMLElement, row: number, col: number) => void): void {
  const cols = table.words[0].rows.length;
  el.style.setProperty('--cols', String(cols));
  el.replaceChildren();
  const add = (cls: string, text = '') => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    el.append(d);
    return d;
  };
  if (table.rowLabels) {
    add('head');
    for (const l of table.rowLabels) add('head', l);
  }
  FORMS.forEach((f, col) => {
    add('head', f + '形');
    for (let row = 0; row < cols; row++) fill(add('cell'), row, col);
  });
}

const wordLine = (w: Word) => `${w.word}${w.word === w.yomi ? '' : `（${w.yomi}）`}${w.stem === '○' ? '' : `　語幹：${w.stem}`}`;

function renderRound(): void {
  const r = s.rounds[s.index];
  s.blank = 0;
  $('progress').textContent = `${s.index + 1} / ${s.rounds.length}`;
  $('title').textContent = `${r.table.group}　${r.table.name}`;
  $('word').textContent = wordLine(r.word);
  buildGrid($('grid'), r.table, (td, row, col) => {
    td.id = `c${row}-${col}`;
    if (!r.blanks.some((b) => b.row === row && b.col === col)) td.textContent = r.word.rows[row][col];
    else td.classList.add('blank');
  });
  $('after').hidden = true;
  $('choices').hidden = false;
  $('prompt').hidden = false;
  renderBlank();
}

function renderBlank(): void {
  const r = s.rounds[s.index];
  const c = r.blanks[s.blank];
  s.failed = false;
  $(`c${c.row}-${c.col}`).classList.add('cur');
  $('prompt').textContent = `${quiz.cellName(r, c)}は？`;
  $('choices').replaceChildren(
    ...quiz.choices(r, c).map((text, i) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.dataset.key = String(i + 1);
      b.onclick = () => answer(b, text);
      return b;
    }),
  );
}

function answer(button: HTMLButtonElement, text: string): void {
  const r = s.rounds[s.index];
  const c = r.blanks[s.blank];
  if (!c) return;
  const key = quiz.keyOf(r.table.id, c);
  const td = $(`c${c.row}-${c.col}`);
  if (text !== quiz.answerOf(r, c)) {
    button.disabled = true;
    td.classList.remove('shake');
    void td.offsetWidth; // アニメーションをやり直す
    td.classList.add('shake');
    sfx.miss();
    if (!s.failed) {
      s.failed = true;
      quiz.record(stats, key, false);
      s.missed.add(`${r.table.name} ${quiz.cellName(r, c)}：${quiz.answerOf(r, c)}`);
      s.total++;
      s.combo = 0;
    }
  } else {
    if (!s.failed) {
      quiz.record(stats, key, true);
      s.total++;
      s.correct++;
      s.best = Math.max(s.best, ++s.combo);
    }
    note(c.col);
    td.textContent = text;
    td.classList.remove('cur', 'blank');
    td.classList.add(s.failed ? 'was-missed' : 'filled');
    s.blank++;
    if (s.blank < r.blanks.length) renderBlank();
    else finishRound();
  }
  $('combo').textContent = s.combo > 1 ? `${s.combo} 連続` : '';
  save('stats', stats);
}

function finishRound(): void {
  const r = s.rounds[s.index];
  sfx.clear();
  $('choices').hidden = true;
  $('prompt').hidden = true;
  $('after').hidden = false;
  $('note').textContent = r.table.note;
  $('nextBtn').textContent = s.index + 1 < s.rounds.length ? '次の表へ' : '結果を見る';
  $('nextBtn').focus({ preventScroll: true });
}

function next(): void {
  if (++s.index < s.rounds.length) return renderRound();
  const sec = Math.round((Date.now() - s.started) / 1000);
  $('score').textContent = `${s.correct} / ${s.total}`;
  $('summary').textContent = `一回で正解した数　・　${sec}秒　・　最大 ${s.best} 連続`;
  $('missed').textContent = s.missed.size ? `まちがえたマス\n${[...s.missed].join('\n')}` : '全部一回で正解しました。';
  show('result');
}

/** 表の形を「か、き、く…」の順に読む。○は「まる」を飛ばす */
function chantText(w: Word): string {
  return w.rows.map((r) => r.filter((f) => f !== '○').map((f) => f.replace(/[()]/g, '').replace('・', 'または')).join('、')).join('。');
}

function zukan(): void {
  $('list').replaceChildren(
    ...TABLES.map((t) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.dataset.id = t.id;
      const name = document.createElement('span');
      name.textContent = `${t.group}　${t.name}`;
      const dots = document.createElement('span');
      dots.className = 'dots';
      dots.append(...quiz.cellsOf(t).map((c) => Object.assign(document.createElement('i'), { className: quiz.stateOf(stats[quiz.keyOf(t.id, c)]) })));
      b.append(name, dots);
      b.onclick = () => detail(t.id);
      return b;
    }),
  );
  show('zukan');
}

function detail(id: string): void {
  const t = tableById(id);
  $('dTitle').textContent = `${t.group}　${t.name}`;
  $('dTables').replaceChildren(
    ...t.words.map((w) => {
      const box = document.createElement('section');
      const p = document.createElement('p');
      p.className = 'word';
      p.textContent = wordLine(w);
      const grid = document.createElement('div');
      grid.className = 'grid';
      buildGrid(grid, t, (td, row, col) => {
        td.textContent = w.rows[row][col];
        td.classList.add(quiz.stateOf(stats[quiz.keyOf(t.id, { row, col })]));
      });
      box.append(p, grid);
      return box;
    }),
  );
  $('dNote').textContent = t.note;
  $('dStart').onclick = () => {
    $<HTMLDialogElement>('detail').close();
    start(() => [quiz.makeRound(t, stats, settings.partial)]);
  };
  $<HTMLDialogElement>('detail').showModal();
  $('detail').scrollTop = 0; // 下のボタンに焦点が移っても、上から読めるように
}

for (const b of $('levels').querySelectorAll('button'))
  b.onclick = () => {
    settings.partial = b.dataset.partial === '1';
    save('settings', settings);
    home();
  };
$<HTMLInputElement>('sound').onchange = (e) => {
  settings.sound = (e.target as HTMLInputElement).checked;
  setSound(settings.sound);
  save('settings', settings);
};
$('startBtn').onclick = () => start(() => quiz.pickTables(TABLES, stats, 5).map((t) => quiz.makeRound(t, stats, settings.partial)));
$('reviewBtn').onclick = () => start(() => quiz.reviewRounds(stats, 5));
$('zukanBtn').onclick = zukan;
$('nextBtn').onclick = next;
$('chantBtn').onclick = () => chant(chantText(s.rounds[s.index].word));
$('againBtn').onclick = () => start(s.make);
$('quitBtn').onclick = $('homeBtn').onclick = $('backBtn').onclick = home;

// PC では 1〜4 で選び、Esc でやめる
document.addEventListener('keydown', (e) => {
  if ($('play').hidden || e.repeat) return;
  if (e.key === 'Escape') return home();
  $('choices').querySelector<HTMLButtonElement>(`button[data-key="${e.key}"]`)?.click();
});

home();
