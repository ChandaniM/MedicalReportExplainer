import { describe, expect, it } from 'vitest';
import { nameKey, nameKeys, TestNameIndex } from '../src/services/rag/testNameIndex.js';

const PAGES = [
  { testId: 'hemoglobin-test', title: 'Hemoglobin Test', otherNames: ['Hb', 'Hgb', 'H&H'] },
  { testId: 'haptoglobin-hp-test', title: 'Haptoglobin (HP) Test', otherNames: [] },
  { testId: 'alt-blood-test', title: 'ALT Blood Test', otherNames: ['Serum Glutamic-Pyruvic Transaminase (SGPT)', 'GPT'] },
  { testId: 'ast-test', title: 'AST Test', otherNames: ['SGOT test'] },
  { testId: 'red-blood-cell-rbc-count', title: 'Red Blood Cell (RBC) Count', otherNames: ['RBC Count'] },
  { testId: 'red-blood-cell-rbc-indices', title: 'Red Blood Cell (RBC) Indices', otherNames: [] },
  { testId: 'protein-in-urine', title: 'Protein in Urine', otherNames: [] },
  { testId: 'creatinine-test', title: 'Creatinine Test', otherNames: ['serum creatinine'] },
  { testId: 'white-blood-count-wbc', title: 'White Blood Count (WBC)', otherNames: [] },
];
const index = new TestNameIndex(PAGES, { TLC: 'white-blood-count-wbc', 'Pus Cells': 'page-that-does-not-exist' });

describe('nameKey', () => {
  it('ignores case, punctuation, filler words, and word order', () => {
    expect(nameKey('Urine Protein')).toBe(nameKey('Protein in Urine'));
    expect(nameKey('S. Creatinine')).toBe(nameKey('Creatinine Test'));
    expect(nameKey('Serum Creatinine')).toBe('creatinine');
  });
});

describe('nameKeys', () => {
  it('treats bracket contents as weaker (secondary) names', () => {
    expect(nameKeys('Serum Glutamic-Pyruvic Transaminase (SGPT)')).toEqual({
      primary: ['glutamic pyruvic sgpt transaminase', 'glutamic pyruvic transaminase'],
      secondary: ['sgpt'],
    });
  });
});

describe('TestNameIndex.match', () => {
  it.each([
    ['HEMOGLOBIN (HB)', ['hemoglobin-test']],
    ['Hb', ['hemoglobin-test']],
    ['SGPT', ['alt-blood-test']],
    ['SGOT', ['ast-test']],
    ['RED BLOOD CELL (RBC) COUNT', ['red-blood-cell-rbc-count']],
    ['RBC Count', ['red-blood-cell-rbc-count']],
    ['Urine Protein', ['protein-in-urine']],
    ['S. Creatinine', ['creatinine-test']],
    ['TLC', ['white-blood-count-wbc']],
  ])('%s -> %j', (name, expected) => {
    expect(index.match(name)).toEqual(expected);
  });

  it('never matches a look-alike name (hemoglobin is not haptoglobin)', () => {
    expect(index.match('Hemoglobin')).not.toContain('haptoglobin-hp-test');
  });

  it.each(['Pus Cells', 'Zebrafish antibody', 'Doctor signature', ''])('gives no page for an unknown name: %j', (name) => {
    expect(index.match(name)).toEqual([]);
  });
});
