import { expect, it } from 'vitest';
import { parseHash, toHash } from './hash';

it('reads committee and member', () => expect(parseHash('#committee=C470&member=A2610')).toEqual({ committee: 'C470', member: 'A2610' }));
it('drops malformed values', () => expect(parseHash('#committee=<x>&member=bob')).toEqual({ committee: '', member: '' }));
it('round-trips and omits empty keys', () => {
  expect(toHash({ committee: 'C470', member: '' })).toBe('#committee=C470');
  expect(toHash({ committee: '', member: '' })).toBe('');
});
