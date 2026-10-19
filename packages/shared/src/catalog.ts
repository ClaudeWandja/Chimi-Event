export const OFFERING_TYPES = ['RENTAL', 'SERVICE'] as const;
export type OfferingType = (typeof OFFERING_TYPES)[number];

export const OFFERING_TYPE_LABELS: Record<OfferingType, string> = {
  RENTAL: 'Location de matériel',
  SERVICE: 'Prestation sur place',
};

export const PRICING_UNITS = [
  'PER_ITEM_PER_DAY',
  'PER_ITEM',
  'PER_EVENT',
  'PER_HOUR',
  'ON_QUOTE',
] as const;
export type PricingUnit = (typeof PRICING_UNITS)[number];

export const PRICING_UNIT_LABELS: Record<PricingUnit, string> = {
  PER_ITEM_PER_DAY: 'par article et par jour',
  PER_ITEM: 'par article',
  PER_EVENT: 'par événement',
  PER_HOUR: 'par heure',
  ON_QUOTE: 'sur devis',
};
