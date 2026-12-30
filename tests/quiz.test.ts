import { describe, expect, it } from 'vitest';
import { TABLES, tableById } from '../src/data';
import { cellsOf, choices, keyOf, makeRound, pickTables, record, reviewRounds, stateOf, weakCount, type Stats } from '../src/quiz';

describe('活用表のデータ', () => {
  it('どの行も6つの形があり、同じ表の語は行数がそろう', () => {
    for (const t of TABLES)
      for (const w of t.words) {
        expect(w.rows.length).toBe(t.words[0].rows.length);
        expect(w.rows.length).toBe(t.rowLabels ? 2 : 1);
        for (const r of w.rows) expect(r.length).toBe(6);
      }
  });
  it('idは重ならない', () => {
    expect(new Set(TABLES.map((t) => t.id)).size).toBe(TABLES.length);
  });
  it('「き」は連用形がない（指示書の誤りを写していない）', () => {
    expect(tableById('ki').words[0].rows[0]).toEqual(['(せ)', '○', 'き', 'し', 'しか', '○']);
  });
});

describe('出題', () => {
  it('4択は重ならず、正解を1つ含む', () => {
    for (const t of TABLES)
      for (const word of t.words)
        for (const c of cellsOf(t)) {
          const list = choices({ table: t, word, blanks: [c] }, c);
          expect(new Set(list).size).toBe(4);
          expect(list).toContain(word.rows[c.row][c.col]);
        }
  });
  it('穴うめは3マスで、苦手なマスを必ず含む', () => {
    const stats: Stats = {};
    record(stats, 'ku:1:5', false);
    for (let i = 0; i < 20; i++) {
      const r = makeRound(tableById('ku'), stats, true);
      expect(r.blanks.length).toBe(3);
      expect(r.blanks).toContainEqual({ row: 1, col: 5 });
    }
  });
  it('おまかせは苦手のある表を選ぶ', () => {
    const stats: Stats = {};
    record(stats, 'ri:0:0', false);
    expect(pickTables(TABLES, stats, 5).map((t) => t.id)).toContain('ri');
  });
});

describe('苦手', () => {
  it('間違えると苦手になり、続けて2回正解すると消える', () => {
    const stats: Stats = {};
    const key = keyOf('tsu', { row: 0, col: 3 });
    record(stats, key, false);
    expect(weakCount(stats)).toBe(1);
    expect(reviewRounds(stats, 5)[0].blanks).toEqual([{ row: 0, col: 3 }]);
    record(stats, key, true);
    expect(stateOf(stats[key])).toBe('weak');
    record(stats, key, true);
    expect(stateOf(stats[key])).toBe('done');
    expect(weakCount(stats)).toBe(0);
  });
});
