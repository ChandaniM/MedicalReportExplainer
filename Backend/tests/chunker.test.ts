import { describe, expect, it } from 'vitest';
import { chunkDocument, documentHash, MAX_CHUNK_CHARS, splitText, stableId } from '../src/services/rag/chunker.js';
import type { LabTestDocument } from '../src/services/rag/medlineplusParser.js';

const MODEL = 'ollama/nomic-embed-text';

const DOC: LabTestDocument = {
  testId: 'complete-blood-count-cbc',
  title: 'Complete Blood Count (CBC)',
  url: 'https://medlineplus.gov/lab-tests/complete-blood-count-cbc/',
  otherNames: ['CBC', 'full blood count'],
  sampleTypes: ['blood'],
  sections: [
    { heading: 'What is it used for?', text: 'A CBC is part of a routine checkup.' },
    { heading: 'What do the results mean?', text: 'Low hemoglobin may be a sign of anemia.' },
  ],
  lastUpdated: 'October 15, 2024',
  source: 'medlineplus',
  attribution: 'Source: MedlinePlus, National Library of Medicine',
  collectedAt: '2026-11-16T00:00:00.000Z',
};

describe('chunkDocument', () => {
  const chunks = chunkDocument(DOC, MODEL);

  it('makes one passage per section, embedded with the test name, other names and heading', () => {
    expect(chunks).toHaveLength(2);
    expect(chunks[1]!.embedText).toBe(
      'Complete Blood Count (CBC) (also called CBC, full blood count)\nWhat do the results mean?\nLow hemoglobin may be a sign of anemia.',
    );
  });

  it('stores the source, url, sample type, model, and reviewed=false with each passage', () => {
    expect(chunks[1]!.payload).toMatchObject({
      testId: 'complete-blood-count-cbc',
      section: 'What do the results mean?',
      text: 'Low hemoglobin may be a sign of anemia.',
      url: DOC.url,
      source: 'medlineplus',
      attribution: 'Source: MedlinePlus, National Library of Medicine',
      sampleType: ['blood'],
      reviewed: false,
      embeddingModel: MODEL,
      chunkIndex: 1,
    });
  });

  it('gives the same ids every time, so storing again replaces instead of duplicating', () => {
    expect(chunkDocument(DOC, MODEL).map((chunk) => chunk.id)).toEqual(chunks.map((chunk) => chunk.id));
    expect(chunks[0]!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe('documentHash', () => {
  it('ignores the download time but changes when the content changes', () => {
    expect(documentHash({ ...DOC, collectedAt: 'later' })).toBe(documentHash(DOC));
    expect(documentHash({ ...DOC, title: 'CBC (updated)' })).not.toBe(documentHash(DOC));
  });
});

describe('splitText', () => {
  it('keeps short text whole', () => {
    expect(splitText('short')).toEqual(['short']);
  });

  it('splits long text between lines, keeping every piece within the limit', () => {
    const line = 'x'.repeat(600);
    const pieces = splitText([line, line, line].join('\n'));
    expect(pieces).toHaveLength(2);
    expect(pieces.every((piece) => piece.length <= MAX_CHUNK_CHARS)).toBe(true);
    expect(pieces.join('\n')).toBe([line, line, line].join('\n'));
  });

  it('splits a very long line between sentences', () => {
    const sentence = `${'word '.repeat(80).trim()}.`;
    const pieces = splitText(Array(6).fill(sentence).join(' '));
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((piece) => piece.length <= MAX_CHUNK_CHARS)).toBe(true);
  });
});

describe('stableId', () => {
  it('is the same for the same input and different otherwise', () => {
    expect(stableId('a')).toBe(stableId('a'));
    expect(stableId('a')).not.toBe(stableId('b'));
  });
});
