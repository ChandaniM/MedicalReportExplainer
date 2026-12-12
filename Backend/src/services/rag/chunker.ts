import { createHash } from 'node:crypto';
import type { LabTestDocument, SampleType } from './medlineplusParser.js';

/** Longest passage, in characters (about 300 words). Longer sections are split. */
export const MAX_CHUNK_CHARS = 1500;

/** What is stored with each passage in the knowledge library. */
export interface KnowledgePayload {
  testId: string;
  title: string;
  otherNames: string[];
  section: string;
  /** The passage text shown to the AI and cited to the user. */
  text: string;
  url: string;
  source: string;
  attribution: string;
  sampleType: SampleType[];
  /** False until a doctor approves the content. */
  reviewed: boolean;
  lastUpdated: string | null;
  /** Fingerprint of the whole page, to skip re-embedding pages that did not change. */
  docHash: string;
  /** Model that made this passage's embedding, e.g. "ollama/nomic-embed-text". */
  embeddingModel: string;
  chunkIndex: number;
}

/** One passage ready to embed and store. */
export interface KnowledgeChunk {
  /** Stable id, so storing the same passage again replaces it. */
  id: string;
  /** What gets embedded: the passage with its test name and section, for better search. */
  embedText: string;
  payload: KnowledgePayload;
}

/**
 * Makes a stable UUID from any text (same text, same id).
 * @param text - Input
 * @returns A UUID-formatted string
 */
export function stableId(text: string): string {
  const hex = createHash('sha256').update(text).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Fingerprint of a page's content (ignores when it was downloaded).
 * @param doc - Collected page
 * @returns A short hash
 */
export function documentHash(doc: LabTestDocument): string {
  const { collectedAt: _collectedAt, ...content } = doc;
  return createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
}

/**
 * Splits long text into pieces of at most `max` characters, breaking between lines.
 * A single line longer than `max` is split between sentences.
 * @param text - Section text
 * @param max - Most characters per piece
 * @returns The pieces
 */
export function splitText(text: string, max = MAX_CHUNK_CHARS): string[] {
  if (text.length <= max) return [text];
  const units = text.split('\n').flatMap((line) => (line.length <= max ? [line] : line.split(/(?<=[.!?])\s+/)));
  const pieces: string[] = [];
  let current = '';
  for (const unit of units) {
    const next = current ? `${current}\n${unit}` : unit;
    if (next.length > max && current) {
      pieces.push(current);
      current = unit;
    } else {
      current = next;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/**
 * Turns one collected page into passages: one per section, longer sections split further.
 * Each passage is embedded together with the test name, its other names, and the section
 * heading, so a search for "Hb low" still finds the right page.
 * @param doc - Collected page
 * @param embeddingModel - Model that will embed the passages (stored with each one)
 * @returns The passages, in page order
 */
export function chunkDocument(doc: LabTestDocument, embeddingModel: string): KnowledgeChunk[] {
  const docHash = documentHash(doc);
  const names = doc.otherNames.length > 0 ? ` (also called ${doc.otherNames.join(', ')})` : '';
  const chunks: KnowledgeChunk[] = [];

  for (const section of doc.sections) {
    for (const text of splitText(section.text)) {
      const chunkIndex = chunks.length;
      chunks.push({
        id: stableId(`${doc.source}:${doc.testId}:${chunkIndex}`),
        embedText: `${doc.title}${names}\n${section.heading}\n${text}`,
        payload: {
          testId: doc.testId,
          title: doc.title,
          otherNames: doc.otherNames,
          section: section.heading,
          text,
          url: doc.url,
          source: doc.source,
          attribution: doc.attribution,
          sampleType: doc.sampleTypes,
          reviewed: false,
          lastUpdated: doc.lastUpdated,
          docHash,
          embeddingModel,
          chunkIndex,
        },
      });
    }
  }
  return chunks;
}
