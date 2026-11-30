import { describe, it, expect } from 'vitest';
import { buildQuote, promotionIssue } from '../src/modules/pricing/pricing.engine.js';
import type { PriceRule, Promotion } from '@prisma/client';

const rule = (over: Partial<PriceRule>): PriceRule => ({
  id: Math.random().toString(36),
  name: 'r',
  nameEn: 'r',
  kind: 'BASE',
  nightlyRateMinor: 10000,
  currency: 'UAH',
  appliesFrom: null,
  appliesTo: null,
  daysOfWeek: '',
  dates: '',
  minNights: null,
  priority: 0,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('pricing engine', () => {
  const rules = [
    rule({ name: 'Base', kind: 'BASE', nightlyRateMinor: 10000, priority: 0 }),
    rule({ name: 'Weekend', kind: 'WEEKEND', nightlyRateMinor: 15000, daysOfWeek: '5,6', priority: 10 }),
  ];

  it('charges base rate on weekdays', () => {
    // Mon 2025-06-02 -> Wed 2025-06-04 = 2 weekday nights
    const q = buildQuote({
      checkIn: new Date('2025-06-02'),
      checkOut: new Date('2025-06-04'),
      rules,
      currency: 'UAH',
    });
    expect(q.nights).toBe(2);
    expect(q.accommodationMinor).toBe(20000);
  });

  it('applies weekend rate on Fri/Sat nights', () => {
    // Fri 2025-06-06 -> Sun 2025-06-08 = Fri + Sat nights = weekend x2
    const q = buildQuote({
      checkIn: new Date('2025-06-06'),
      checkOut: new Date('2025-06-08'),
      rules,
      currency: 'UAH',
    });
    expect(q.accommodationMinor).toBe(30000);
  });

  it('treats a weekend rule with no days as Fri/Sat nights, not Sunday', () => {
    const noDays = [rule({ name: 'Base', kind: 'BASE', nightlyRateMinor: 10000 }), rule({ name: 'Weekend', kind: 'WEEKEND', nightlyRateMinor: 15000, daysOfWeek: '', priority: 10 })];
    // Fri 6 → Mon 9 June 2025: Fri, Sat, Sun nights
    const q = buildQuote({ checkIn: new Date('2025-06-06'), checkOut: new Date('2025-06-09'), rules: noDays, currency: 'UAH' });
    expect(q.nightly.map((n) => n.rateMinor)).toEqual([15000, 15000, 10000]);
  });

  const promo = (over: Partial<Promotion> = {}): Promotion => ({
    id: 'p',
    title: '10 off',
    titleEn: '',
    slug: 'ten',
    body: '',
    bodyEn: '',
    imageMediaId: null,
    discountType: 'PERCENT',
    discountValue: 10,
    validFrom: null,
    validTo: null,
    minNights: null,
    checkInDays: '',
    isPublic: false,
    isActive: true,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  });
  // Mon 2 → Wed 4 June 2025: two weekday nights at 10000.
  const promoQuote = (over: Partial<Promotion> = {}, checkIn = '2025-06-02', checkOut = '2025-06-04') =>
    buildQuote({ checkIn: new Date(checkIn), checkOut: new Date(checkOut), rules, currency: 'UAH', promotion: promo(over) });

  it('applies a percent promotion to accommodation only', () => {
    const q = promoQuote();
    expect(q.discountMinor).toBe(2000);
    expect(q.totalMinor).toBe(18000);
    expect(q.promotion).toEqual({ slug: 'ten', issue: null });
  });

  it('caps a fixed promotion at the accommodation price', () => {
    expect(promoQuote({ discountType: 'FIXED', discountValue: 5000 }).discountMinor).toBe(5000);
    expect(promoQuote({ discountType: 'FIXED', discountValue: 99999 }).totalMinor).toBe(0);
  });

  it('skips the discount when the stay does not meet the conditions, and says why', () => {
    const cases: [Partial<Promotion>, string][] = [
      [{ minNights: 3 }, 'MIN_NIGHTS'],
      [{ checkInDays: '5,6' }, 'CHECK_IN_DAY'],
      [{ validFrom: new Date('2025-06-03') }, 'DATES'],
      [{ validTo: new Date('2025-06-01') }, 'DATES'],
    ];
    for (const [over, issue] of cases) {
      const q = promoQuote(over);
      expect(q.discountMinor).toBe(0);
      expect(q.totalMinor).toBe(20000);
      expect(q.promotion?.issue).toBe(issue);
    }
  });

  describe('public promotions', () => {
    const quote = (link: Promotion | null, publics: Promotion[], checkOut = '2025-06-04') =>
      buildQuote({ checkIn: new Date('2025-06-02'), checkOut: new Date(checkOut), rules, currency: 'UAH', promotion: link, publicPromotions: publics });
    const pub = (over: Partial<Promotion>) => promo({ isPublic: true, ...over });

    it('applies a public promotion without a link', () => {
      const q = quote(null, [pub({ id: 'a', slug: 'all', discountValue: 5 })]);
      expect(q.discountMinor).toBe(1000);
      expect(q.promotion).toEqual({ slug: 'all', issue: null });
    });

    it('gives only the biggest discount among those the stay qualifies for', () => {
      const q = quote(promo({ discountValue: 10 }), [
        pub({ id: 'a', slug: 'small', discountValue: 5 }),
        pub({ id: 'b', slug: 'big', discountType: 'FIXED', discountValue: 3000 }),
        pub({ id: 'c', slug: 'huge-but-long', discountValue: 50, minNights: 5 }),
      ]);
      expect(q.discountMinor).toBe(3000);
      expect(q.promotion).toEqual({ slug: 'big', issue: null });
    });

    it('prefers the link on a tie', () => {
      expect(quote(promo({ discountValue: 10 }), [pub({ id: 'a', slug: 'same', discountValue: 10 })]).promotion?.slug).toBe('ten');
    });

    it("falls back to a public one when the link's does not qualify", () => {
      const q = quote(promo({ minNights: 5 }), [pub({ id: 'a', slug: 'all', discountValue: 5 })]);
      expect(q.promotion).toEqual({ slug: 'all', issue: null });
      expect(q.discountMinor).toBe(1000);
    });

    it("reports the link's reason when nothing applies", () => {
      const q = quote(promo({ minNights: 5 }), [pub({ id: 'a', slug: 'all', checkInDays: '5' })]);
      expect(q.discountMinor).toBe(0);
      expect(q.promotion).toEqual({ slug: 'ten', issue: 'MIN_NIGHTS' });
      expect(quote(null, [pub({ id: 'a', slug: 'all', checkInDays: '5' })]).promotion).toBeNull();
    });
  });

  it('counts the validity window inclusively on the check-in date', () => {
    const day = new Date('2025-06-02');
    expect(promotionIssue(promo({ validFrom: day, validTo: day }), day, 1)).toBeNull();
    expect(promotionIssue(promo({ checkInDays: '1', minNights: 2 }), day, 2)).toBeNull(); // Monday
  });

  describe('specific dates (DATES rule)', () => {
    const withDates = [
      ...rules,
      rule({ name: 'Christmas', kind: 'DATES', dates: '2026-12-25,2026-12-26,2027-04-04', nightlyRateMinor: 30000, priority: 20 }),
    ];
    const night = (checkIn: string, checkOut: string) =>
      buildQuote({ checkIn: new Date(checkIn), checkOut: new Date(checkOut), rules: withDates, currency: 'UAH' }).nightly.map(
        (n) => [n.date, n.rateMinor],
      );

    it('applies only to the listed dates, not to the days between or around them', () => {
      // Wed 23, Thu 24, Fri 25, Sat 26, Sun 27 → 25th and 26th use the DATES rate
      expect(night('2026-12-23', '2026-12-28')).toEqual([
        ['2026-12-23', 10000],
        ['2026-12-24', 10000],
        ['2026-12-25', 30000],
        ['2026-12-26', 30000],
        ['2026-12-27', 10000],
      ]);
    });

    it('beats the weekend rate by priority, and works for a single night and a non-contiguous list', () => {
      expect(night('2027-04-04', '2027-04-05')).toEqual([['2027-04-04', 30000]]); // a Sunday
      expect(night('2026-12-25', '2026-12-26')).toEqual([['2026-12-25', 30000]]); // a Friday: DATES > WEEKEND
    });

    it('is ignored when inactive or when the list is empty', () => {
      const off = [...rules, rule({ kind: 'DATES', dates: '2026-12-25', isActive: false, nightlyRateMinor: 30000, priority: 20 })];
      const empty = [...rules, rule({ kind: 'DATES', dates: '', nightlyRateMinor: 30000, priority: 20 })];
      for (const rs of [off, empty]) {
        const q = buildQuote({ checkIn: new Date('2026-12-25'), checkOut: new Date('2026-12-26'), rules: rs, currency: 'UAH' });
        expect(q.nightly[0]!.rateMinor).toBe(15000); // plain Friday weekend rate
      }
    });
  });
});
