// How a promotion reads to a guest, in the current site language: title, terms, the discount
// ("−10%" / "−1 000 грн") and its conditions as short phrases ("from 3 nights", "check-in Mon, Tue").
import { useCallback } from 'react';
import { useLanguage } from '@/i18n/LanguageContext';
import { useFormatDate } from '@/i18n/DateLocaleProvider';
import { usePrice } from '@/shared/usePrice';
import type { PublicPromotion } from '@/shared/types';

// Index = Date#getDay() (0 = Sunday), what checkInDays stores; listed Monday first.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function usePromotionText() {
  const { t, tp, lang } = useLanguage();
  const fmtDate = useFormatDate();
  const price = usePrice();

  return useCallback(
    (p: PublicPromotion) => {
      const days = p.checkInDays.split(',').filter(Boolean).map(Number);
      const conditions: string[] = [];
      if (p.minNights) conditions.push(t('promotions.cond.minNights', { nights: tp('booking.nightsCount', p.minNights) }));
      if (days.length) {
        const names = WEEK_ORDER.filter((d) => days.includes(d)).map((d) => t(`admin.pricing.day.${DAY_KEYS[d]}`));
        conditions.push(t('promotions.cond.days', { days: names.join(', ') }));
      }
      if (p.validFrom && p.validTo) {
        conditions.push(t('promotions.cond.between', { from: fmtDate(p.validFrom), to: fmtDate(p.validTo) }));
      } else if (p.validTo) {
        conditions.push(t('promotions.cond.until', { to: fmtDate(p.validTo) }));
      } else if (p.validFrom) {
        conditions.push(t('promotions.cond.from', { from: fmtDate(p.validFrom) }));
      }
      return {
        title: lang === 'en' ? p.titleEn || p.title : p.title,
        body: lang === 'en' ? p.bodyEn || p.body : p.body,
        discount: p.discountType === 'FIXED' ? `−${price.format(p.discountValue)}` : `−${p.discountValue}%`,
        conditions,
      };
    },
    [t, tp, lang, fmtDate, price],
  );
}
