import { expect, it } from 'vitest';
import {
  draftKeywords,
  draftSubtitle,
  keywordField,
  missingWords,
  removedEntries,
} from './keyword-push';

const listing = {
  name: 'Fernly',
  subtitle: 'Plant care & light meter',
  keywords: 'plant,care,water,repot, Repot,succulent',
};

it('finds the words of a term that no indexed field has yet', () => {
  expect(missingWords('plant care', listing)).toEqual([]);
  expect(missingWords('Houseplant care', listing)).toEqual(['houseplant']);
  expect(missingWords('water reminder', listing)).toEqual(['reminder']);
});

it('cleans repeats out of the keyword field and appends new words', () => {
  expect(keywordField(listing)).toBe('water,repot,succulent');
  expect(keywordField(listing, ['houseplant'])).toBe('water,repot,succulent,houseplant');
  expect(removedEntries(listing.keywords, 'water,repot,succulent')).toEqual(['plant', 'care']);
});

it('drafts the keyword field, or says the term is covered, or that it will not fit', () => {
  expect(draftKeywords('plant care', listing)).toEqual({ kind: 'covered' });
  expect(draftKeywords('houseplant', listing)).toEqual({
    kind: 'keywords',
    missing: ['houseplant'],
    after: 'water,repot,succulent,houseplant',
    fits: true,
  });
  const full = { ...listing, keywords: 'x'.repeat(98) };
  expect(draftKeywords('houseplant', full)).toMatchObject({ fits: false });
});

it('checks a written subtitle and frees what it now covers from the keyword field', () => {
  const ok = draftSubtitle('houseplant', listing, ' Houseplant care & water ');
  expect(ok).toEqual({
    subtitle: 'Houseplant care & water',
    tooLong: false,
    carriesTerm: true,
    keywords: 'plant,repot,succulent',
  });
  expect(draftSubtitle('houseplant', listing, 'Plant care').carriesTerm).toBe(false);
  expect(draftSubtitle('houseplant', listing, 'Houseplant care and light meter app').tooLong).toBe(
    true,
  );
});
