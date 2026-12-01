import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useLanguage } from '@/i18n/LanguageContext';
import type {
  GalleryResponse,
  PublicPromotion,
  PublicReview,
  ReviewInvite,
  SiteContent,
  UnavailableRange,
} from '@/shared/types';

// Editable site copy comes in the current site language (ContentBlock per locale).
export const useSiteContent = () => {
  const { lang } = useLanguage();
  return useQuery({
    queryKey: ['content', lang],
    queryFn: async () => (await api.get<SiteContent>('/content', { params: { locale: lang } })).data,
  });
};

// Public price list: tariffs, paid extras and the "what's included" list (names in both languages).
export interface PublicRule {
  id: string;
  name: string;
  nameEn: string;
  kind: 'BASE' | 'WEEKEND' | 'SEASONAL' | 'DATES';
  nightlyRateMinor: number;
  currency: string;
  appliesFrom?: string | null;
  appliesTo?: string | null;
  daysOfWeek: string;
  dates?: string;
  minNights?: number | null;
  priority: number;
}
export interface PublicAddon {
  id: string;
  name: string;
  nameEn: string;
  description?: string | null;
  descriptionEn?: string | null;
  priceMinor: number;
  currency: string;
  unit: 'PER_STAY' | 'PER_NIGHT' | 'PER_PERSON';
}
export interface PublicIncluded {
  id: string;
  name: string;
  nameEn: string;
  icon: string;
}

export const usePricing = () =>
  useQuery({
    queryKey: ['pricing'],
    queryFn: async () =>
      (await api.get<{ rules: PublicRule[]; addons: PublicAddon[]; included: PublicIncluded[] }>('/pricing')).data,
  });

export const useReviews = () =>
  useQuery({
    queryKey: ['reviews'],
    queryFn: async () =>
      (await api.get('/reviews')).data as {
        reviews: PublicReview[];
        summary: { count: number; average: number | null };
      },
  });

// index.html asks for /api/gallery before the app's JS has even loaded (for the splash photo). The first
// query takes that answer; any later one (a refetch, another page) asks the API as usual.
declare global {
  interface Window {
    __earlyGallery?: Promise<GalleryResponse | null>;
  }
}
function takeEarlyGallery(): Promise<GalleryResponse | null> | undefined {
  const early = window.__earlyGallery;
  window.__earlyGallery = undefined;
  return early;
}

export const useGallery = () =>
  useQuery({
    queryKey: ['gallery'],
    queryFn: async () => {
      const early = await takeEarlyGallery();
      return early ?? (await api.get<GalleryResponse>('/gallery')).data;
    },
  });

export const useAvailability = (from: string, to: string) =>
  useQuery({
    queryKey: ['availability', from, to],
    queryFn: async () =>
      (await api.get('/availability', { params: { from, to } })).data as {
        unavailable: UnavailableRange[];
      },
  });

// The review invitation a guest got after their stay (/review/:token). 404 = unknown token.
export const useReviewInvite = (token: string) =>
  useQuery({
    queryKey: ['review-invite', token],
    queryFn: async () => (await api.get<ReviewInvite>(`/reviews/invite/${token}`)).data,
    retry: false,
  });

// The promotion a /booking?promo=<slug> link points to; null when it is unknown, off or over.
export const usePromotion = (slug: string | null) =>
  useQuery({
    queryKey: ['promotion', slug],
    enabled: !!slug,
    retry: false,
    queryFn: async () => {
      try {
        return (await api.get<PublicPromotion>(`/promotions/${encodeURIComponent(slug!)}`)).data;
      } catch (err) {
        if ((err as { response?: { status?: number } })?.response?.status === 404) return null;
        throw err;
      }
    },
  });

// Promotions for all guests, for the home page section (empty when there are none).
export const usePublicPromotions = () =>
  useQuery({
    queryKey: ['promotions'],
    queryFn: async () => (await api.get<PublicPromotion[]>('/promotions')).data,
  });
