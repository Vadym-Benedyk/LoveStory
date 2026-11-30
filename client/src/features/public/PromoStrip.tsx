// Thin semi-transparent strip at the bottom of the sticky site header while there are promotions
// for all guests (same data as the home page Promotions section). Links to that section.
// The guest can close it for the rest of the visit; a new or changed set of promotions shows it again.
import { useEffect, useState } from 'react';
import { IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import { useLanguage } from '@/i18n/LanguageContext';
import { usePublicPromotions } from '@/shared/api/queries';
import { usePromotionText } from '@/shared/usePromotionText';
import styles from './PublicLayout.module.scss';

const DISMISS_KEY = 'promoStripDismissed';
// Height of the strip; sections' scroll-margin-top adds it (see HomePage.module.scss).
export const PROMO_STRIP_HEIGHT = 36;

// Storage can be unavailable (private mode, blocked site data): then the strip just can't be hidden
// for the session, which is fine.
const readDismissed = () => {
  try {
    return sessionStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
};
const writeDismissed = (value: string) => {
  try {
    sessionStorage.setItem(DISMISS_KEY, value);
  } catch {
    /* ignore */
  }
};

export function PromoStrip({ hidden = false }: { hidden?: boolean }) {
  const { t } = useLanguage();
  const { data: promotions } = usePublicPromotions();
  const text = usePromotionText();
  // Which set of promotions the guest closed the strip for.
  const signature = (promotions ?? []).map((p) => `${p.slug}:${p.discountType}:${p.discountValue}`).join('|');
  const [dismissed, setDismissed] = useState<string | null>(readDismissed);
  const visible = !hidden && !!promotions?.length && dismissed !== signature;

  // Anchored sections leave room for the strip under the sticky header.
  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.style.setProperty('--promo-strip-h', `${PROMO_STRIP_HEIGHT}px`);
    else root.style.removeProperty('--promo-strip-h');
    return () => {
      root.style.removeProperty('--promo-strip-h');
    };
  }, [visible]);

  if (!visible || !promotions) return null;

  const [first] = promotions;
  const firstText = text(first!);
  const message =
    promotions.length === 1
      ? t('promoStrip.one', { title: firstText.title, discount: firstText.discount })
      : t('promoStrip.many', { count: promotions.length, discount: firstText.discount, title: firstText.title });

  return (
    <div className={styles.promoStrip} style={{ height: PROMO_STRIP_HEIGHT }} role="region" aria-label={t('promotions.title')}>
      <a href="/#promotions" className={styles.promoStripLink}>
        <LocalOfferIcon fontSize="inherit" aria-hidden />
        <span className={styles.promoStripText}>{message}</span>
        <span className={styles.promoStripMore}>{t('promoStrip.more')} →</span>
      </a>
      <IconButton
        size="small"
        aria-label={t('promoStrip.close')}
        onClick={() => {
          writeDismissed(signature);
          setDismissed(signature);
        }}
        className={styles.promoStripClose}
      >
        <CloseIcon fontSize="inherit" />
      </IconButton>
    </div>
  );
}
