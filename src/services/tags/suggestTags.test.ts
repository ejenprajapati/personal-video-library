import { describe, expect, it } from 'vitest';
import { suggestTags } from './suggestTags';

describe('suggestTags', () => {
  it('suggests programming topics from a tutorial title', () => {
    const tags = suggestTags({
      title: 'Complete Python Django REST API Tutorial',
    });
    expect(tags).toContain('Python');
    expect(tags).toContain('Django');
    expect(tags).toContain('REST API');
    expect(tags).toContain('Programming');
    expect(tags).toContain('Tutorial');
    expect(tags.length).toBeLessThanOrEqual(5);
  });

  it('suggests technology tags for a how-to hardware title', () => {
    const tags = suggestTags({ title: 'How to Build a PC' });
    expect(tags).toContain('Tutorial');
    expect(tags).toContain('Hardware');
    expect(tags).toContain('Technology');
  });

  it('is deterministic and capped at 5', () => {
    const input = {
      title: 'Python Django React Docker Kubernetes Tutorial Course Review Documentary',
      description: 'machine learning and data science with sql and linux',
    };
    const first = suggestTags(input);
    const second = suggestTags(input);
    expect(first).toEqual(second);
    expect(first.length).toBeLessThanOrEqual(5);
  });

  it('excludes existing tags and source noise', () => {
    const tags = suggestTags({
      title: 'Python tutorial watch online',
      sourceName: 'YouTube',
      existingTagNames: ['python'],
    });
    expect(tags.map((t) => t.toLowerCase())).not.toContain('python');
    expect(tags.map((t) => t.toLowerCase())).not.toContain('youtube');
    expect(tags.map((t) => t.toLowerCase())).not.toContain('watch');
    expect(tags.map((t) => t.toLowerCase())).not.toContain('online');
  });

  it('weights title hits above description-only free tokens', () => {
    const tags = suggestTags({
      title: 'Docker containers explained',
      description: 'also kubernetes orchestration',
    });
    expect(tags).toContain('Docker');
    expect(tags).toContain('Kubernetes');
    expect(tags.indexOf('Docker')).toBeLessThan(tags.indexOf('Kubernetes'));
  });

  it('strips diacritics for matching and respects the enabled flag', () => {
    const tags = suggestTags({ title: 'Pokémon programming tutorial' });
    expect(tags).toContain('Programming');
    expect(suggestTags({ title: 'Python tutorial' }, { enabled: false })).toEqual([]);
  });

  it('returns nothing meaningless for a sparse title', () => {
    expect(suggestTags({ title: 'a' })).toEqual([]);
    expect(suggestTags({})).toEqual([]);
  });
});
