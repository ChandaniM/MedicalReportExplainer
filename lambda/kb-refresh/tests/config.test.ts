import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('saves to knowledge/medlineplus/ in the bucket by default', () => {
    expect(loadConfig({ KNOWLEDGE_BUCKET: 'my-bucket' })).toEqual({ bucket: 'my-bucket', prefix: 'knowledge/medlineplus/', maxContinuations: 5 });
  });

  it('adds the trailing slash to a custom folder', () => {
    expect(loadConfig({ KNOWLEDGE_BUCKET: 'b', KNOWLEDGE_PREFIX: 'kb/pages' }).prefix).toBe('kb/pages/');
  });

  it('needs no AI key and names every missing or invalid setting', () => {
    expect(() => loadConfig({ MAX_CONTINUATIONS: '99' })).toThrow(/KNOWLEDGE_BUCKET.*MAX_CONTINUATIONS/);
  });
});
