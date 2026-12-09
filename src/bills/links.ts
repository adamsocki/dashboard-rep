const base = import.meta.env.BASE_URL;

/**
 * District map URL for a seat. 2026 (the default) opens the 2026 maps with live results, as the bills
 * profile always did; an earlier election year opens that year's map.
 */
export const districtMapUrl = (slug: 'house' | 'senate', district: number, year = 2026): string =>
  year === 2026
    ? `${base}#chamber=${slug}&mode=historical&year=2026&district=${district}&results=live`
    : `${base}#chamber=${slug}&mode=historical&year=${year}&district=${district}`;

export const PAGES = [
  { id: 'map', label: 'District map', href: base },
  { id: 'bills', label: 'Bills', href: `${base}bills/` },
  { id: 'house', label: 'House', href: `${base}house/` },
  { id: 'senate', label: 'Senate', href: `${base}senate/` },
] as const;
export type PageId = (typeof PAGES)[number]['id'];
