const base = import.meta.env.BASE_URL;

/** District map URL for a seat (2026 maps, live results), as the bills profile already used. */
export const districtMapUrl = (slug: 'house' | 'senate', district: number): string =>
  `${base}#chamber=${slug}&mode=historical&year=2026&district=${district}&results=live`;

export const PAGES = [
  { id: 'map', label: 'District map', href: base },
  { id: 'bills', label: 'Bills', href: `${base}bills/` },
  { id: 'house', label: 'House', href: `${base}house/` },
  { id: 'senate', label: 'Senate', href: `${base}senate/` },
] as const;
export type PageId = (typeof PAGES)[number]['id'];
