import { useFormatDate } from '@/i18n/DateLocaleProvider';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Container,
  Divider,
  Grid,
  Paper,
  Stack,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';
import { PickersDay, type PickersDayProps } from '@mui/x-date-pickers/PickersDay';
import dayjs, { type Dayjs } from 'dayjs';
import { useMutation } from '@tanstack/react-query';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { api } from '@/shared/api/client';
import { useAvailability, usePromotion, useSiteContent } from '@/shared/api/queries';
import type { PublicPromotion, Quote } from '@/shared/types';
import { usePrice } from '@/shared/usePrice';
import { PhoneMaskInput, isCompleteUaPhone } from '@/shared/ui/PhoneMaskInput';
import { roomyCalendarSx } from '@/shared/ui/calendarSx';
import { useLanguage } from '@/i18n/LanguageContext';
import styles from './BookingPage.module.scss';

const fmt = (d: Dayjs) => d.format('YYYY-MM-DD');
const GUEST_OPTIONS = 6;
// Same rules as the server (booking.schema.ts) so the guest learns about problems before sending.
const NAME_RE = /\p{L}/u; // at least one letter
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_COMMENT = 2000;

// The spam limits (server booking.service.ts) get a message in the visitor's language; other
// errors show the server's own message.
function bookingErrorText(error: unknown, t: (key: string) => string): string {
  const err = (error as { response?: { data?: { error?: { code?: string; message?: string } } } })?.response?.data?.error;
  if (err?.code === 'TOO_MANY_OPEN_REQUESTS') return t('booking.tooManyOpen');
  if (err?.code === 'RATE_LIMITED') return t('booking.rateLimited');
  return err?.message ?? t('booking.error');
}
// Keep in sync with server/src/modules/booking/booking.schema.ts.
const MAX_NIGHTS = 60;
const MAX_DAYS_AHEAD = 730;
// Weekday keys by Date#getDay() (0 = Sunday), shown Monday first — same as admin → Promotions.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Calendar day that also paints the selected stay as a range (check-in → check-out).
type RangeDayProps = PickersDayProps<Dayjs> & { rangeStart?: Dayjs | null; rangeEnd?: Dayjs | null };
function RangeDay({ rangeStart, rangeEnd, day, ...other }: RangeDayProps) {
  const isEdge = [rangeStart, rangeEnd].some((d) => d && day.isSame(d, 'day'));
  const inside =
    rangeStart && rangeEnd && day.isAfter(rangeStart, 'day') && day.isBefore(rangeEnd, 'day');
  return (
    <PickersDay
      {...other}
      day={day}
      selected={isEdge}
      sx={
        inside
          ? { bgcolor: (th) => alpha(th.palette.primary.main, 0.15) }
          : isEdge
            ? {
                // Keep the selected day readable in every state (default hover/focus turn it pale).
                '&.Mui-selected, &.Mui-selected:focus': { bgcolor: 'primary.main', color: 'primary.contrastText' },
                '&.Mui-selected:hover': { bgcolor: 'primary.dark' },
              }
            : undefined
      }
    />
  );
}

export function BookingPage() {
  const { t, tp, lang } = useLanguage();
  const price = usePrice();
  const fmtDate = useFormatDate();
  // A promotion link: /booking?promo=<slug>. Only a promotion the server knows (and that is on)
  // is sent with the quote and the request; the server decides whether the stay qualifies.
  const [searchParams] = useSearchParams();
  const promoSlug = searchParams.get('promo');
  const { data: promo } = usePromotion(promoSlug);
  const promotionSlug = promo?.slug;
  // The guest picks NIGHTS: one click = one night; a second, later click = last night of the
  // stay. Check-out is the morning after the last night.
  const [firstNight, setFirstNight] = useState<Dayjs | null>(null);
  const [lastNight, setLastNight] = useState<Dayjs | null>(null);
  const checkIn = firstNight;
  const checkOut = lastNight ? lastNight.add(1, 'day') : null;
  const [form, setForm] = useState({ guestName: '', guestPhone: '', guestEmail: '', comments: '', website: '' });
  // Guests: a plain 1…6 list (or up to the capacity if the house sleeps more). Picking more
  // than the capacity from admin Settings is allowed and flagged for the owner's call.
  const { data: content } = useSiteContent();
  const capacity = Math.max(1, content?.settings?.capacity ?? 4);
  const guestOptions = Math.max(GUEST_OPTIONS, capacity);
  const [guestsCount, setGuestsCount] = useState(2);
  const [consent, setConsent] = useState(false);
  // Validation messages appear after the first submit attempt (not while the guest is typing).
  const [showErrors, setShowErrors] = useState(false);

  const rangeStart = dayjs().startOf('month');
  const rangeEnd = dayjs().add(12, 'month').endOf('month');
  const { data: avail } = useAvailability(fmt(rangeStart), fmt(rangeEnd));

  // Nights that are taken (confirmed bookings + manual blocks), as YYYY-MM-DD.
  const blocked = useMemo(() => {
    const set = new Set<string>();
    for (const r of avail?.unavailable ?? []) {
      let cur = dayjs(r.start);
      const end = dayjs(r.end);
      while (cur.isBefore(end)) {
        set.add(cur.format('YYYY-MM-DD'));
        cur = cur.add(1, 'day');
      }
    }
    return set;
  }, [avail]);

  // Every night from `from` to `to` (inclusive) is free. Check-out day itself is not a night, so
  // a stay may end the morning another guest arrives (back-to-back stays).
  const nightsFree = (from: Dayjs, to: Dayjs) => {
    for (let cur = from; !cur.isAfter(to, 'day'); cur = cur.add(1, 'day')) {
      if (blocked.has(fmt(cur))) return false;
    }
    return true;
  };

  // A day in the calendar = that night. Past and taken nights can't be picked.
  const isDisabled = (d: Dayjs) => d.isBefore(dayjs(), 'day') || blocked.has(fmt(d));
  // The same limits as the API (server booking.schema.ts: MAX_NIGHTS, MAX_DAYS_AHEAD), so the calendar
  // never offers a stay the server would refuse.
  const lastBookableNight = dayjs().add(MAX_DAYS_AHEAD, 'day');

  const quoteMut = useMutation({
    mutationFn: async (range: { checkIn: Dayjs; checkOut: Dayjs }) =>
      (
        await api.post<Quote>('/quote', {
          checkIn: fmt(range.checkIn),
          checkOut: fmt(range.checkOut),
          promotionSlug,
          addons: [],
        })
      ).data,
  });

  const bookingMut = useMutation({
    mutationFn: async () =>
      (
        await api.post('/bookings', {
          guestName: form.guestName.trim(),
          guestPhone: `+${form.guestPhone}`, // unmasked digits from the mask: 380XXXXXXXXX
          guestsCount,
          guestEmail: form.guestEmail.trim() || undefined,
          checkIn: fmt(checkIn!),
          checkOut: fmt(checkOut!),
          comments: form.comments.trim() || undefined,
          promotionSlug,
          addons: [],
          consent,
          website: form.website,
        })
      ).data as { reference: string; message: string },
  });

  const select = (first: Dayjs, last: Dayjs) => {
    setFirstNight(first);
    setLastNight(last);
    quoteMut.mutate({ checkIn: first, checkOut: last.add(1, 'day') });
  };

  const handleDay = (d: Dayjs) => {
    if (isDisabled(d)) return;
    const singleNight = firstNight && lastNight && firstNight.isSame(lastNight, 'day');
    if (singleNight && d.isSame(firstNight, 'day')) return; // same date again: nothing to change
    if (
      singleNight &&
      d.isAfter(firstNight, 'day') &&
      d.diff(firstNight, 'day') < MAX_NIGHTS &&
      nightsFree(firstNight, d)
    ) {
      select(firstNight, d); // second click extends the stay up to this night
    } else {
      // First click, a click after a multi-night range, an earlier date, or a range that would
      // cross a taken night or be longer than MAX_NIGHTS → start over with this one night.
      select(d, d);
    }
  };

  // The promotion loaded after the dates were picked: price them again with it.
  useEffect(() => {
    if (promotionSlug && firstNight && lastNight) quoteMut.mutate({ checkIn: firstNight, checkOut: lastNight.add(1, 'day') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promotionSlug]);

  const promoText = (p: PublicPromotion) => ({
    title: lang === 'en' ? p.titleEn || p.title : p.title,
    body: lang === 'en' ? p.bodyEn || p.body : p.body,
    discount: t(p.discountType === 'FIXED' ? 'booking.promo.discount.fixed' : 'booking.promo.discount.percent', {
      value: p.discountType === 'FIXED' ? price.format(p.discountValue) : p.discountValue,
    }),
  });
  // Why the selected stay does not get the discount, in the guest's words.
  const promoIssueText = (p: PublicPromotion, issue: string) => {
    if (issue === 'MIN_NIGHTS') return t('booking.promo.issue.MIN_NIGHTS', { nights: tp('booking.nightsCount', p.minNights ?? 0) });
    if (issue === 'CHECK_IN_DAY') {
      const days = p.checkInDays.split(',').filter(Boolean).map(Number);
      const names = WEEK_ORDER.filter((d) => days.includes(d)).map((d) => t(`admin.pricing.day.${DAY_KEYS[d]}`));
      return t('booking.promo.issue.CHECK_IN_DAY', { days: names.join(', ') });
    }
    const dates = `${p.validFrom ? fmtDate(p.validFrom) : '…'} – ${p.validTo ? fmtDate(p.validTo) : '…'}`;
    return t('booking.promo.issue.DATES', { dates });
  };
  // A link's promotion that didn't apply says why (unless it simply gives nothing on these dates).
  const promoIssue = promo && quoteMut.data?.promotion?.issue !== 'NO_DISCOUNT' ? quoteMut.data?.promotion?.issue : null;
  // The promotion that gave the discount: the link's, or one that applies to everyone.
  const appliedSlug = quoteMut.data?.promotion && !quoteMut.data.promotion.issue ? quoteMut.data.promotion.slug : null;
  const { data: appliedPromo } = usePromotion(appliedSlug);

  const errors = {
    dates: !checkIn || !checkOut,
    name: form.guestName.trim().length < 2 || !NAME_RE.test(form.guestName),
    phone: !isCompleteUaPhone(form.guestPhone),
    email: form.guestEmail.trim() !== '' && !EMAIL_RE.test(form.guestEmail.trim()),
    consent: !consent,
    minStay: quoteMut.data ? !quoteMut.data.meetsMinNights : false,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors) => showErrors && errors[key];

  const onSubmit = () => {
    setShowErrors(true);
    if (!hasErrors) bookingMut.mutate();
  };

  // Start at the top when the form opens (fresh mount) and when the short confirmation screen
  // replaces the long form — otherwise the heading sits hidden under the sticky header.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [bookingMut.isSuccess]);

  if (bookingMut.isSuccess) {
    return (
      <Container className={styles.page}>
        <Paper className={styles.confirm} elevation={0}>
          <Typography variant="h3" gutterBottom>
            {t('booking.success.title')}
          </Typography>
          <Alert severity="info" sx={{ mt: 2 }}>
            {t('booking.success.note')}
          </Alert>
          <Button component={RouterLink} to="/" variant="contained" size="large" sx={{ mt: 3 }}>
            {t('booking.success.backHome')}
          </Button>
        </Paper>
      </Container>
    );
  }

  return (
    <Container className={styles.page}>
      <Typography variant="h2" gutterBottom>
        {t('booking.title')}
      </Typography>
      <Typography className={styles.intro}>{t('booking.intro')}</Typography>

      {promoSlug && promo === null && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {t('booking.promo.unavailable')}
        </Alert>
      )}
      {promo && (
        <Alert severity="success" icon={false} sx={{ mb: 3 }}>
          <Typography fontWeight={700}>{t('booking.promo.title', { title: promoText(promo).title })}</Typography>
          <Typography variant="body2">{promoText(promo).discount}</Typography>
          {promoText(promo).body && (
            <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-line' }}>
              {promoText(promo).body}
            </Typography>
          )}
        </Alert>
      )}

      <Grid container spacing={4}>
        <Grid item xs={12} md={7}>
          <Paper elevation={0} className={styles.calendarCard}>
              <DateCalendar
                disablePast
                maxDate={lastBookableNight}
                shouldDisableDate={isDisabled}
                onChange={(d) => d && handleDay(d)}
                // Selection is drawn by RangeDay; keeping the picker's own value empty makes
                // every click (even on an already highlighted day) reach handleDay.
                value={null}
                sx={roomyCalendarSx}
                slots={{ day: RangeDay }}
                slotProps={{ day: { rangeStart: firstNight, rangeEnd: lastNight } as Partial<RangeDayProps> }}
              />
            <Stack direction="row" spacing={2} className={styles.legend}>
              <span><i className={styles.dotAvailable} /> {t('booking.legend.available')}</span>
              <span><i className={styles.dotBlocked} /> {t('booking.legend.unavailable')}</span>
            </Stack>
            {checkIn && checkOut ? (
              <>
                <Typography variant="body2" fontWeight={600}>
                  {t('booking.checkin')}: {fmtDate(checkIn)} · {t('booking.checkout')}:{' '}
                  {fmtDate(checkOut)} · {tp('booking.nightsCount', checkOut.diff(checkIn, 'day'))}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t(checkOut.diff(checkIn, 'day') === 1 ? 'booking.hintExtend' : 'booking.hintRestart')}
                </Typography>
              </>
            ) : (
              <Typography variant="body2">{t('booking.hintSelect')}</Typography>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12} md={5}>
          <Paper elevation={0} className={styles.formCard}>
            {quoteMut.data && (
              <Box className={styles.quote}>
                <Typography variant="h6">{tp('booking.nightsCount', quoteMut.data.nights)}</Typography>
                <Typography variant="h4">
                  {price.format(quoteMut.data.totalMinor)}
                </Typography>
                {quoteMut.data.discountMinor > 0 && (
                  <Typography variant="body2" color="success.main">
                    {appliedPromo
                      ? t('booking.promo.appliedNamed', { title: promoText(appliedPromo).title })
                      : t('booking.promo.applied')}
                    : −{price.format(quoteMut.data.discountMinor)} ·{' '}
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      {t('booking.priceWithout', {
                        price: price.format(quoteMut.data.totalMinor + quoteMut.data.discountMinor),
                      })}
                    </Box>
                  </Typography>
                )}
                {promo && promoIssue && (
                  <Alert severity="info" sx={{ mt: 1 }}>
                    {promoIssueText(promo, promoIssue)}
                  </Alert>
                )}
                {!quoteMut.data.meetsMinNights && (
                  <Alert severity="warning" sx={{ mt: 1 }}>
                    {t('booking.minStay', {
                      nights: tp('booking.nightsCount', quoteMut.data.minNights ?? 0),
                    })}
                  </Alert>
                )}
                <Divider sx={{ my: 2 }} />
              </Box>
            )}

            <Stack spacing={2}>
              <TextField
                label={t('booking.form.name')}
                required
                autoComplete="name"
                inputProps={{ maxLength: 120 }}
                value={form.guestName}
                onChange={(e) => setForm({ ...form, guestName: e.target.value })}
                error={show('name')}
              />
              <TextField
                label={t('booking.form.phone')}
                required
                type="tel"
                autoComplete="tel"
                value={form.guestPhone}
                onChange={(e) => setForm({ ...form, guestPhone: e.target.value })}
                error={show('phone')}
                InputProps={{ inputComponent: PhoneMaskInput as never }}
                InputLabelProps={{ shrink: true }} // the mask placeholder is always visible
              />
              <TextField
                label={t('booking.form.email')}
                type="email"
                autoComplete="email"
                inputProps={{ maxLength: 200 }}
                value={form.guestEmail}
                onChange={(e) => setForm({ ...form, guestEmail: e.target.value })}
                error={show('email')}
              />
              <TextField
                select
                label={t('booking.form.guests')}
                value={guestsCount}
                onChange={(e) => setGuestsCount(Number(e.target.value))}
                // Not an error: just sets expectations; the owner discusses it on the phone.
                helperText={guestsCount > capacity ? t('booking.form.guestsOverCapacity', { capacity }) : undefined}
              >
                {Array.from({ length: guestOptions }, (_, i) => i + 1).map((n) => (
                  <MenuItem key={n} value={n}>
                    {n}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label={t('booking.form.comments')}
                multiline
                minRows={2}
                inputProps={{ maxLength: MAX_COMMENT }}
                value={form.comments}
                onChange={(e) => setForm({ ...form, comments: e.target.value })}
              />
              {/* honeypot */}
              <input
                type="text"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                tabIndex={-1}
                autoComplete="off"
                style={{ display: 'none' }}
              />
              {/* The consent message is shown once, in the summary alert below. */}
              <label className={styles.consent}>
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{t('booking.form.consent')}</span>
              </label>
              <Typography variant="body2" color="text.secondary">
                {t('booking.form.termsHint')}
                <RouterLink to="/terms" target="_blank" rel="noopener">
                  {t('booking.form.termsLink')}
                </RouterLink>
                .
              </Typography>

              {/* All validation messages live here once; fields only get a red outline. */}
              {showErrors && hasErrors && (
                <Alert severity="warning">
                  {[
                    errors.dates && t('booking.validation.dates'),
                    errors.minStay && t('booking.validation.minStay'),
                    errors.name && t('booking.validation.name'),
                    errors.phone && t('booking.validation.phone'),
                    errors.email && t('booking.validation.email'),
                    errors.consent && t('booking.validation.consent'),
                  ]
                    .filter(Boolean)
                    .map((m) => (
                      <div key={m as string}>{m}</div>
                    ))}
                </Alert>
              )}

              {bookingMut.isError && (
                <Alert severity="error">
                  {bookingErrorText(bookingMut.error, t)}
                </Alert>
              )}

              {/* Always clickable: a disabled button gives no clue what's missing. */}
              <Button size="large" variant="contained" disabled={bookingMut.isPending} onClick={onSubmit}>
                {bookingMut.isPending ? t('booking.sending') : t('booking.submit')}
              </Button>
              <Typography variant="caption" color="text.secondary">
                {t('booking.noPayment')}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>
    </Container>
  );
}
