import { expect, it } from 'vitest';
import { parseHash, toHash } from './hash';

it('reads legislature, committee and member', () => {
  expect(parseHash('#leg=88&committee=12163&member=5808')).toEqual({ leg: 88, committee: '12163', member: '5808' });
  expect(parseHash('#leg=90&member=A2535')).toEqual({ leg: 90, committee: '', member: 'A2535' });
});
it('drops malformed values', () => expect(parseHash('#leg=x&committee=<x>&member=bob')).toEqual({ leg: 0, committee: '', member: '' }));
it('round-trips and omits empty keys', () => {
  expect(toHash({ leg: 88, committee: '12163', member: '' })).toBe('#leg=88&committee=12163');
  expect(toHash({ leg: 0, committee: '', member: '' })).toBe('');
});
