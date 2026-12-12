import type { ExplanationSource } from '../../types/explanation.js';
import type { FoundPassage } from './knowledgeStore.js';

/**
 * Turns found passages into the sources the user sees: one per page section, with link and credit.
 * @param passages - Passages an explanation or answer is based on
 * @returns The sources, without duplicates, in the order given
 */
export function toSources(passages: FoundPassage[]): ExplanationSource[] {
  const seen = new Set<string>();
  return passages
    .filter((passage) => {
      const key = `${passage.url}#${passage.section}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(({ title, section, url, attribution }) => ({ title, section, url, attribution }));
}
