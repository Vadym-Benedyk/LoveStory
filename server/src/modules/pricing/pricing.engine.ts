// Pure pricing engine — no DB, fully unit-testable.
// Resolves a nightly rate per night from the active rule set, then layers add-ons & promo.

import type { PriceRule, Addon, Promotion } from '@prisma/client';
import { eachNight, isWeekend, nightsBetween, toDateOnly } from '../../lib/dates.js';

export interface QuoteAddonInput {
  addon: Addon;
  quantity: number;
}

export interface QuoteBreakdownNight {
  date: string;
  rateMinor: number;
  ruleName: string;
}

export interface QuoteResult {
  nights: number;
  nightly: QuoteBreakdownNight[];
  accommodationMinor: number;
  addonsMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  minNights: number | null;
  meetsMinNights: boolean;
  // Set when a promotion was asked for: its slug, and why it did not apply (null = it applied).
  promotion: { slug: string; issue: PromotionIssue | null } | null;
}

// NO_DISCOUNT: it qualifies but gives nothing (e.g. a stay with no priced nights).
export type PromotionIssue = 'DATES' | 'MIN_NIGHTS' | 'CHECK_IN_DAY' | 'NO_DISCOUNT';
type PromotionConditions = Pick<Promotion, 'validFrom' | 'validTo' | 'minNights' | 'checkInDays'>;

// daysOfWeek is stored as a CSV string under SQLite (e.g. "5,6"). Parse to numbers.
// Empty tokens are dropped: Number('') is 0, which would read "" as Sunday.
function parseDays(csv: string): number[] {
  return csv
    .split(',')
    .filter((s) => s.trim() !== '')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n));
}

// Pick the highest-priority active rule that applies to a given night.
function resolveNightRule(date: Date, rules: PriceRule[]): PriceRule | undefined {
  const base = rules.find((r) => r.kind === 'BASE' && r.isActive);
  const candidates = rules
    .filter((r) => {
      if (!r.isActive) return false;
      if (r.kind === 'SEASONAL') {
        if (!r.appliesFrom || !r.appliesTo) return false;
        return toDateOnly(date) >= toDateOnly(r.appliesFrom) && toDateOnly(date) < toDateOnly(r.appliesTo);
      }
      if (r.kind === 'DATES') {
        // Specific dates (holidays etc.): the rule covers the night that starts on each listed date.
        return String(r.dates ?? '')
          .split(',')
          .includes(date.toISOString().slice(0, 10));
      }
      if (r.kind === 'WEEKEND') {
        // String() handles the SQLite CSV ("5,6") and is defensive across schema versions.
        const days = parseDays(String(r.daysOfWeek));
        return isWeekend(date, days.length ? days : [5, 6]);
      }
      return false; // BASE handled as fallback
    })
    .sort((a, b) => b.priority - a.priority);

  return candidates[0] ?? base;
}

// Why a stay does not qualify for a promotion, or null when it does. validFrom/validTo bound the
// check-in date (inclusive); checkInDays lists the weekdays a stay may start on ("" = any).
export function promotionIssue(
  promotion: PromotionConditions,
  checkIn: Date,
  nights: number,
): PromotionIssue | null {
  const day = toDateOnly(checkIn);
  if (promotion.validFrom && day < toDateOnly(promotion.validFrom)) return 'DATES';
  if (promotion.validTo && day > toDateOnly(promotion.validTo)) return 'DATES';
  if (promotion.minNights != null && nights < promotion.minNights) return 'MIN_NIGHTS';
  const days = parseDays(String(promotion.checkInDays ?? ''));
  if (days.length && !days.includes(day.getUTCDay())) return 'CHECK_IN_DAY';
  return null;
}

// The discount a promotion gives on this accommodation price (conditions not checked here).
function promotionDiscount(promotion: Promotion, accommodationMinor: number): number {
  if (!promotion.discountValue) return 0;
  if (promotion.discountType === 'PERCENT') return Math.round((accommodationMinor * promotion.discountValue) / 100);
  if (promotion.discountType === 'FIXED') return Math.min(promotion.discountValue, accommodationMinor);
  return 0; // PACKAGE pricing is bespoke; handled by explicit rules elsewhere.
}

export function buildQuote(params: {
  checkIn: Date;
  checkOut: Date;
  rules: PriceRule[];
  addons?: QuoteAddonInput[];
  promotion?: Promotion | null; // the one from the guest's link
  publicPromotions?: Promotion[]; // "for everyone" promotions, applied without a link
  currency: string;
}): QuoteResult {
  const { checkIn, checkOut, rules, addons = [], promotion, publicPromotions = [], currency } = params;
  const nights = nightsBetween(checkIn, checkOut);

  const nightly: QuoteBreakdownNight[] = eachNight(checkIn, checkOut).map((d) => {
    const rule = resolveNightRule(d, rules);
    return {
      date: d.toISOString().slice(0, 10),
      rateMinor: rule?.nightlyRateMinor ?? 0,
      ruleName: rule?.name ?? 'No rate',
    };
  });

  const accommodationMinor = nightly.reduce((s, n) => s + n.rateMinor, 0);

  const addonsMinor = addons.reduce((sum, { addon, quantity }) => {
    const q = Math.max(1, quantity);
    switch (addon.unit) {
      case 'PER_NIGHT':
        return sum + addon.priceMinor * nights * q;
      case 'PER_PERSON':
        return sum + addon.priceMinor * q; // q carries person count
      case 'PER_STAY':
      default:
        return sum + addon.priceMinor * q;
    }
  }, 0);

  // Promotions don't add up: the stay gets the single biggest discount among the link's promotion
  // and the public ones it qualifies for (on a tie, the link's promotion).
  const linkIssue = promotion ? promotionIssue(promotion, checkIn, nights) : null;
  const candidates = [...(promotion ? [promotion] : []), ...publicPromotions.filter((p) => p.id !== promotion?.id)];
  let applied: Promotion | null = null;
  let discountMinor = 0;
  for (const p of candidates) {
    if (promotionIssue(p, checkIn, nights)) continue;
    const d = promotionDiscount(p, accommodationMinor);
    if (d > discountMinor) {
      applied = p;
      discountMinor = d;
    }
  }

  // Minimum-stay: the strictest minNights among rules that touched this stay.
  const minNights = nightly.reduce<number | null>((min, n) => {
    const rule = rules.find((r) => r.name === n.ruleName);
    if (rule?.minNights == null) return min;
    return min == null ? rule.minNights : Math.max(min, rule.minNights);
  }, null);

  const totalMinor = accommodationMinor + addonsMinor - discountMinor;

  return {
    nights,
    nightly,
    accommodationMinor,
    addonsMinor,
    discountMinor,
    totalMinor,
    currency,
    minNights,
    meetsMinNights: minNights == null || nights >= minNights,
    // The applied promotion; otherwise the link's one with the reason it did not apply.
    promotion: applied
      ? { slug: applied.slug, issue: null }
      : promotion
        ? { slug: promotion.slug, issue: linkIssue ?? 'NO_DISCOUNT' }
        : null,
  };
}
