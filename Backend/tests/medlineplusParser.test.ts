import { describe, expect, it } from 'vitest';
import { guessSampleTypes, parseIndex, parseTestPage } from '../src/services/rag/medlineplusParser.js';

const INDEX = `
  <a href="/lab-tests/complete-blood-count-cbc/">CBC</a>
  <a href="https://medlineplus.gov/lab-tests/urine-test/">Urine</a>
  <a href="/lab-tests/complete-blood-count-cbc/">CBC again</a>
  <a href="/lab-tests/">All tests</a>
  <a href="/ency/article/003642.htm">Encyclopedia (copyrighted)</a>
  <a href="/lab-tests/../../etc/">Bad</a>`;

const PAGE = `<html><body>
  <h1>Complete Blood Count (CBC)</h1>
  <img src="x.png" alt="picture">
  <h2>What is a Complete Blood Count?</h2>
  <p>A CBC measures:</p><ul><li>Red blood cells</li><li>White blood cells</li></ul>
  <p>Other names for a complete blood count: CBC, full blood count, blood cell count</p>
  <h2>What happens during a complete blood count?</h2>
  <p>A health care professional will take a blood sample from a vein in your arm.</p>
  <h2>What do the results mean?</h2>
  <p>Low hemoglobin may be a sign of anemia.</p>
  <h2>References</h2><ul><li>Some book, 2020</li></ul>
  <h2>Related Medical Tests</h2><ul><li>Hematocrit</li></ul>
  <div>Last updated October 15, 2024</div>
</body></html>`;

describe('parseIndex', () => {
  it('keeps only unique lab-test page slugs', () => {
    expect(parseIndex(INDEX)).toEqual(['complete-blood-count-cbc', 'urine-test']);
  });
});

describe('parseTestPage', () => {
  const doc = parseTestPage(PAGE, 'complete-blood-count-cbc')!;

  it('reads the title, other names, url, date and attribution', () => {
    expect(doc).toMatchObject({
      testId: 'complete-blood-count-cbc',
      title: 'Complete Blood Count (CBC)',
      url: 'https://medlineplus.gov/lab-tests/complete-blood-count-cbc/',
      otherNames: ['CBC', 'full blood count', 'blood cell count'],
      sampleTypes: ['blood'],
      lastUpdated: 'October 15, 2024',
      source: 'medlineplus',
      attribution: 'Source: MedlinePlus, National Library of Medicine',
    });
  });

  it('keeps explanation sections as plain text with list items on their own lines', () => {
    expect(doc.sections.map((section) => section.heading)).toEqual([
      'What is a Complete Blood Count?',
      'What happens during a complete blood count?',
      'What do the results mean?',
    ]);
    expect(doc.sections[0]!.text).toContain('- Red blood cells\n- White blood cells');
    expect(doc.sections[2]!.text).toBe('Low hemoglobin may be a sign of anemia.');
  });

  it('drops references and related links', () => {
    expect(JSON.stringify(doc)).not.toContain('Some book');
    expect(JSON.stringify(doc)).not.toContain('Hematocrit');
  });

  it('reads the short "Other names:" form too', () => {
    const page = '<h1>Hemoglobin Test</h1><h2>What is a Hemoglobin Test?</h2><p>It measures hemoglobin.</p><p>Other names: Hb, Hgb, H&amp;H</p>';
    expect(parseTestPage(page, 'hemoglobin-test')!.otherNames).toEqual(['Hb', 'Hgb', 'H&H']);
  });

  it('returns null for a page without content', () => {
    expect(parseTestPage('<html><body><p>Not found</p></body></html>', 'missing')).toBeNull();
  });
});

describe('guessSampleTypes', () => {
  it.each([
    ['You will be asked to provide a urine sample in a cup.', ['urine']],
    ['A provider will take a blood sample. You may also give a urine sample.', ['blood', 'urine']],
    ['You will collect a stool sample at home.', ['stool']],
    ['A swab is used to take cells from your throat.', ['swab']],
    ['Cough up sputum into a cup. Sputum is not the same as saliva.', ['sputum']],
    ['You will spit into a tube to give a saliva sample.', ['saliva']],
    ['A small tissue sample is removed in a biopsy.', ['tissue']],
    ['You will answer questions about your mood.', ['other']],
  ])('%s -> %j', (text, expected) => {
    expect(guessSampleTypes(text)).toEqual(expected);
  });
});
