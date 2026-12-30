/** 出題と成績の計算。画面には触れない */
import { FORMS, TABLES, type Table, type Word } from './data';

export interface CellStat {
  ok: number;
  ng: number;
  /** 続けて正解した回数。間違えると0 */
  streak: number;
}
export type Stats = Record<string, CellStat>;
export type CellState = 'new' | 'weak' | 'half' | 'done';

export interface Cell {
  row: number;
  col: number;
}
export interface Round {
  table: Table;
  word: Word;
  /** うめる順（左の列の上から下へ、次に右の列） */
  blanks: Cell[];
}
export type Rand = () => number;

export const keyOf = (tableId: string, c: Cell) => `${tableId}:${c.row}:${c.col}`;

export function cellsOf(t: Table): Cell[] {
  return t.words[0].rows.flatMap((r, row) => r.map((_, col) => ({ row, col })));
}

export function stateOf(s: CellStat | undefined): CellState {
  if (!s) return 'new';
  if (s.streak >= 2) return 'done';
  return s.ng > 0 ? 'weak' : 'half';
}

export function record(stats: Stats, key: string, correct: boolean): void {
  const s = (stats[key] ??= { ok: 0, ng: 0, streak: 0 });
  if (correct) {
    s.ok++;
    s.streak++;
  } else {
    s.ng++;
    s.streak = 0;
  }
}

export function shuffle<T>(list: T[], rand: Rand = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const weakCells = (t: Table, stats: Stats) => cellsOf(t).filter((c) => stateOf(stats[keyOf(t.id, c)]) === 'weak');
const inOrder = (cells: Cell[]) => [...cells].sort((a, b) => a.row - b.row || a.col - b.col);

/** partial なら3マスだけ空ける。苦手なマスを先に選ぶ */
export function makeRound(t: Table, stats: Stats, partial: boolean, rand: Rand = Math.random): Round {
  const word = t.words[Math.floor(rand() * t.words.length)];
  const all = cellsOf(t);
  if (!partial) return { table: t, word, blanks: all };
  const rank = { weak: 0, new: 1, half: 2, done: 3 };
  const picked = shuffle(all, rand)
    .sort((a, b) => rank[stateOf(stats[keyOf(t.id, a)])] - rank[stateOf(stats[keyOf(t.id, b)])])
    .slice(0, 3);
  return { table: t, word, blanks: inOrder(picked) };
}

/** おまかせ：苦手のある表、まだの表、覚えかけの表の順に選ぶ */
export function pickTables(tables: Table[], stats: Stats, count: number, rand: Rand = Math.random): Table[] {
  const score = (t: Table) => {
    const states = cellsOf(t).map((c) => stateOf(stats[keyOf(t.id, c)]));
    if (states.includes('weak')) return 0;
    if (states.includes('new')) return 1;
    return states.includes('half') ? 2 : 3;
  };
  return shuffle(tables, rand).sort((a, b) => score(a) - score(b)).slice(0, count);
}

/** にがて直し：苦手なマスだけを空ける */
export function reviewRounds(stats: Stats, count: number, rand: Rand = Math.random): Round[] {
  const weak = TABLES.filter((t) => weakCells(t, stats).length);
  return shuffle(weak, rand).slice(0, count).map((table) => ({
    table,
    word: table.words[Math.floor(rand() * table.words.length)],
    blanks: weakCells(table, stats),
  }));
}

export const weakCount = (stats: Stats) => TABLES.reduce((n, t) => n + weakCells(t, stats).length, 0);

export const answerOf = (r: Round, c: Cell) => r.word.rows[c.row][c.col];
export const cellName = (r: Round, c: Cell) => `${r.table.rowLabels ? r.table.rowLabels[c.row] + '・' : ''}${FORMS[c.col]}形`;

/** 4択。まちがいの候補は同じ表の形を先に使い、足りなければほかの表から取る */
export function choices(r: Round, c: Cell, rand: Rand = Math.random): string[] {
  const answer = answerOf(r, c);
  const near = new Set(r.word.rows.flat());
  near.delete(answer);
  const picked = shuffle([...near], rand).slice(0, 3);
  const far = shuffle([...new Set(TABLES.flatMap((t) => t.words.flatMap((w) => w.rows.flat())))], rand);
  for (const f of far) {
    if (picked.length >= 3) break;
    if (f !== answer && !picked.includes(f)) picked.push(f);
  }
  return shuffle([answer, ...picked], rand);
}
