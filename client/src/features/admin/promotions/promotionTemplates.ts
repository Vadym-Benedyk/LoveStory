// Ready-made promotions for admin → Promotions → "From a template". A template only fills in the
// "new promotion" form; the owner reviews it (amount, dates, texts) before saving.
// Conditions use what the pricing engine supports: check-in window, minimum nights, check-in days.
import dayjs, { type Dayjs } from 'dayjs';
import type { DiscountType } from '@/shared/types';

export interface PromotionTemplate {
  key: string;
  title: string; // Ukrainian
  titleEn: string;
  slug: string;
  body: string;
  bodyEn: string;
  discountType: DiscountType;
  value: number; // percent, or hryvnias for FIXED
  minNights?: number;
  checkInDays?: number[]; // Date#getDay(): 0 = Sunday
  // Check-in window, worked out when the template is picked (so it is never in the past).
  window?: () => { from: Dayjs; to: Dayjs };
}

// The coming (or current) low season: 1 November – 31 March. Starts today when already inside it.
function lowSeason(): { from: Dayjs; to: Dayjs } {
  const today = dayjs().startOf('day');
  const m = today.month(); // 0 = January
  if (m >= 10) return { from: today, to: dayjs(new Date(today.year() + 1, 2, 31)) };
  if (m <= 2) return { from: today, to: dayjs(new Date(today.year(), 2, 31)) };
  return { from: dayjs(new Date(today.year(), 10, 1)), to: dayjs(new Date(today.year() + 1, 2, 31)) };
}

export const PROMOTION_TEMPLATES: PromotionTemplate[] = [
  {
    key: 'longStay',
    title: 'Довгий відпочинок',
    titleEn: 'Long stay',
    slug: 'long-stay',
    body: 'Залишайтеся від трьох ночей — і отримайте знижку 10% на проживання.',
    bodyEn: 'Stay three nights or more and get 10% off the accommodation.',
    discountType: 'PERCENT',
    value: 10,
    minNights: 3,
  },
  {
    key: 'week',
    title: 'Тиждень на природі',
    titleEn: 'A week in nature',
    slug: 'week-in-nature',
    body: 'Сім ночей і більше біля річки — знижка 20% на проживання.',
    bodyEn: 'Seven nights or more by the river: 20% off the accommodation.',
    discountType: 'PERCENT',
    value: 20,
    minNights: 7,
  },
  {
    key: 'midweek',
    title: 'Тиха середина тижня',
    titleEn: 'Quiet midweek',
    slug: 'midweek',
    body: 'Заїзд з понеділка по четвер, від двох ночей — знижка 15% на проживання.',
    bodyEn: 'Check in Monday to Thursday for two nights or more: 15% off the accommodation.',
    discountType: 'PERCENT',
    value: 15,
    minNights: 2,
    checkInDays: [1, 2, 3, 4],
  },
  {
    key: 'weekend',
    title: 'Романтичні вихідні',
    titleEn: 'Romantic weekend',
    slug: 'romantic-weekend',
    body: 'Заїзд у п’ятницю на дві ночі — мінус 1 000 грн від вартості проживання.',
    bodyEn: 'Check in on Friday for two nights: 1,000 UAH off the accommodation.',
    discountType: 'FIXED',
    value: 1000,
    minNights: 2,
    checkInDays: [5],
  },
  {
    key: 'lowSeason',
    title: 'Затишний не сезон',
    titleEn: 'Cosy low season',
    slug: 'low-season',
    body: 'З листопада по березень — знижка 15% на проживання від двох ночей. Камін, чан і тиша.',
    bodyEn: 'November to March: 15% off the accommodation for two nights or more. Fireplace, hot tub and quiet.',
    discountType: 'PERCENT',
    value: 15,
    minNights: 2,
    window: lowSeason,
  },
];
