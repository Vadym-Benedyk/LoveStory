// Admin → Promotions. Each promotion is a discount the owner shares as a link
// (/booking?promo=<slug>): the booking page then shows its terms and applies it to the price when
// the stay meets the conditions (check-in window, minimum nights, check-in weekdays).
import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  ListItemText,
  Menu,
  MenuItem,
  InputAdornment,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import LinkIcon from '@mui/icons-material/Link';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs, { type Dayjs } from 'dayjs';
import { useFormatDate } from '@/i18n/DateLocaleProvider';
import { useLanguage } from '@/i18n/LanguageContext';
import { usePrice } from '@/shared/usePrice';
import { useToast } from '@/shared/ui/ToastProvider';
import type { DiscountType } from '@/shared/types';
import { apiError } from '../errors';
import { usePromotionActions, usePromotions, type AdminPromotion, type PromotionInput } from '../api';
import { PROMOTION_TEMPLATES, type PromotionTemplate } from './promotionTemplates';

// Index matches Date#getDay() (0 = Sunday), which is what checkInDays stores. Shown Monday first.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

const bookingLink = (slug: string) => `${window.location.origin}/booking?promo=${slug}`;
const parseDays = (csv: string) => (csv ? csv.split(',').filter(Boolean).map(Number) : []);

interface Form {
  title: string;
  titleEn: string;
  slug: string;
  slugTouched: boolean; // until the owner edits the link name, it follows the English title
  body: string;
  bodyEn: string;
  discountType: DiscountType;
  value: string; // percent, or hryvnias for FIXED
  validFrom: Dayjs | null;
  validTo: Dayjs | null;
  minNights: string;
  checkInDays: number[];
  isPublic: boolean;
  isActive: boolean;
}

const emptyForm: Form = {
  title: '',
  titleEn: '',
  slug: '',
  slugTouched: false,
  body: '',
  bodyEn: '',
  discountType: 'PERCENT',
  value: '',
  validFrom: null,
  validTo: null,
  minNights: '',
  checkInDays: [],
  isPublic: false,
  isActive: true,
};

export function PromotionsPage() {
  const { t, tp, lang } = useLanguage();
  const fmtDate = useFormatDate();
  const price = usePrice();
  const toast = useToast();
  const { data: promotions = [], isLoading } = usePromotions();
  const { create, update, remove } = usePromotionActions();

  const [dialogId, setDialogId] = useState<string | null | undefined>(undefined); // undefined = closed
  const [form, setForm] = useState<Form>(emptyForm);
  const [submitted, setSubmitted] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const openNew = () => {
    setForm(emptyForm);
    setSubmitted(false);
    create.reset();
    update.reset();
    setDialogId(null);
  };
  // A template fills the "new promotion" form; nothing is saved until the owner presses Save.
  const [templateMenu, setTemplateMenu] = useState<HTMLElement | null>(null);
  const openFromTemplate = (tpl: PromotionTemplate) => {
    setTemplateMenu(null);
    const range = tpl.window?.();
    openNew();
    setForm({
      ...emptyForm,
      title: tpl.title,
      titleEn: tpl.titleEn,
      slug: tpl.slug,
      slugTouched: true,
      body: tpl.body,
      bodyEn: tpl.bodyEn,
      discountType: tpl.discountType,
      value: String(tpl.value),
      validFrom: range?.from ?? null,
      validTo: range?.to ?? null,
      minNights: tpl.minNights ? String(tpl.minNights) : '',
      checkInDays: tpl.checkInDays ?? [],
    });
  };
  const templateSummary = (tpl: PromotionTemplate) =>
    [
      tpl.discountType === 'FIXED' ? `−${price.format(tpl.value * 100)}` : `−${tpl.value}%`,
      tpl.minNights ? t('admin.promotions.fromNights', { nights: tp('booking.nightsCount', tpl.minNights) }) : null,
      tpl.checkInDays?.length
        ? `${t('admin.promotions.arrival')}: ${WEEK_ORDER.filter((d) => tpl.checkInDays!.includes(d))
            .map((d) => t(`admin.pricing.day.${DAY_KEYS[d]}`))
            .join(', ')}`
        : null,
      tpl.window ? t('admin.promotions.template.season') : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const openEdit = (p: AdminPromotion) => {
    setForm({
      title: p.title,
      titleEn: p.titleEn,
      slug: p.slug,
      slugTouched: true,
      body: p.body,
      bodyEn: p.bodyEn,
      discountType: p.discountType,
      value: String(p.discountType === 'FIXED' ? p.discountValue / 100 : p.discountValue),
      validFrom: p.validFrom ? dayjs(p.validFrom) : null,
      validTo: p.validTo ? dayjs(p.validTo) : null,
      minNights: p.minNights != null ? String(p.minNights) : '',
      checkInDays: parseDays(p.checkInDays),
      isPublic: p.isPublic,
      isActive: p.isActive,
    });
    setSubmitted(false);
    create.reset();
    update.reset();
    setDialogId(p.id);
  };
  const close = () => setDialogId(undefined);

  // Client-side checks mirror the server (promotions.routes.ts); the server has the last word.
  const value = Number(form.value);
  const minNights = form.minNights ? Number(form.minNights) : null;
  const errors = {
    title: !form.title.trim(),
    titleEn: !form.titleEn.trim(),
    slug: form.slug.length < 2 || !SLUG_RE.test(form.slug),
    value:
      !(value > 0) ||
      (form.discountType === 'PERCENT' && (value > 100 || !Number.isInteger(value))),
    minNights: minNights != null && !(Number.isInteger(minNights) && minNights >= 1 && minNights <= 60),
    validTo: !!(form.validFrom && form.validTo && form.validTo.isBefore(form.validFrom, 'day')),
  };
  const invalid = Object.values(errors).some(Boolean);
  const show = (k: keyof typeof errors) => submitted && errors[k];

  const mutation = dialogId ? update : create;
  const serverError = mutation.error ? apiError(mutation.error) : null;
  const slugTaken = serverError?.code === 'SLUG_TAKEN';

  const save = () => {
    setSubmitted(true);
    if (invalid) return;
    const payload: PromotionInput = {
      title: form.title.trim(),
      titleEn: form.titleEn.trim(),
      slug: form.slug,
      body: form.body.trim(),
      bodyEn: form.bodyEn.trim(),
      discountType: form.discountType,
      discountValue: form.discountType === 'FIXED' ? Math.round(value * 100) : value,
      validFrom: form.validFrom ? form.validFrom.format('YYYY-MM-DD') : null,
      validTo: form.validTo ? form.validTo.format('YYYY-MM-DD') : null,
      minNights,
      checkInDays: [...form.checkInDays].sort().join(','),
      isPublic: form.isPublic,
      isActive: form.isActive,
    };
    if (dialogId) update.mutate({ id: dialogId, patch: payload }, { onSuccess: close });
    else create.mutate(payload, { onSuccess: close });
  };

  const onDelete = (p: AdminPromotion) => {
    if (!window.confirm(t('admin.promotions.deleteConfirm'))) return;
    remove.mutate(p.id, {
      onError: (err) =>
        toast.error(
          apiError(err).code === 'PROMOTION_IN_USE' ? t('admin.promotions.inUse') : t('admin.promotions.deleteError'),
        ),
    });
  };

  const copyLink = (slug: string) =>
    navigator.clipboard
      .writeText(bookingLink(slug))
      .then(() => toast.success(t('admin.promotions.linkCopied')))
      .catch(() => toast.error(t('admin.promotions.copyError')));

  const discountLabel = (p: Pick<AdminPromotion, 'discountType' | 'discountValue'>) =>
    p.discountType === 'FIXED' ? `−${price.format(p.discountValue)}` : `−${p.discountValue}%`;

  const conditions = (p: AdminPromotion) => {
    const parts: string[] = [];
    if (p.validFrom || p.validTo) {
      parts.push(
        `${t('admin.promotions.checkIn')}: ${p.validFrom ? fmtDate(p.validFrom) : '…'} – ${p.validTo ? fmtDate(p.validTo) : '…'}`,
      );
    }
    if (p.minNights) parts.push(t('admin.promotions.fromNights', { nights: tp('booking.nightsCount', p.minNights) }));
    const days = parseDays(p.checkInDays);
    if (days.length) {
      const names = WEEK_ORDER.filter((d) => days.includes(d)).map((d) => t(`admin.pricing.day.${DAY_KEYS[d]}`));
      parts.push(`${t('admin.promotions.arrival')}: ${names.join(', ')}`);
    }
    return parts.length ? parts : [t('admin.promotions.noConditions')];
  };

  // Past the end of its check-in window: the link no longer works, though the switch is on.
  const isOver = (p: AdminPromotion) => !!p.validTo && dayjs(p.validTo).isBefore(dayjs(), 'day');

  return (
    <>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1} gap={2}>
        <Typography variant="h4">{t('admin.promotions.title')}</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end">
          <Button
            variant="outlined"
            startIcon={<AutoAwesomeIcon />}
            onClick={(e) => setTemplateMenu(e.currentTarget)}
            aria-haspopup="menu"
          >
            {t('admin.promotions.fromTemplate')}
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openNew}>
            {t('admin.promotions.add')}
          </Button>
        </Stack>
      </Stack>
      <Menu anchorEl={templateMenu} open={!!templateMenu} onClose={() => setTemplateMenu(null)}>
        {PROMOTION_TEMPLATES.map((tpl) => (
          <MenuItem key={tpl.key} onClick={() => openFromTemplate(tpl)}>
            <ListItemText
              primary={lang === 'en' ? tpl.titleEn : tpl.title}
              secondary={templateSummary(tpl)}
            />
          </MenuItem>
        ))}
      </Menu>
      <Typography color="text.secondary" mb={3}>
        {t('admin.promotions.intro')}
      </Typography>

      {isLoading ? (
        <Typography>{t('admin.common.loading')}</Typography>
      ) : promotions.length === 0 ? (
        <Typography color="text.secondary">{t('admin.promotions.emptyHint')}</Typography>
      ) : (
        <TableContainer component={Paper} elevation={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('admin.promotions.col.name')}</TableCell>
                <TableCell>{t('admin.promotions.col.discount')}</TableCell>
                <TableCell>{t('admin.promotions.col.conditions')}</TableCell>
                <TableCell>{t('admin.promotions.col.bookings')}</TableCell>
                <TableCell>{t('admin.promotions.col.active')}</TableCell>
                <TableCell align="right">{t('admin.pricing.col.actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {promotions.map((p) => (
                <TableRow key={p.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography fontWeight={600}>{lang === 'en' ? p.titleEn || p.title : p.title}</Typography>
                      {p.isPublic && (
                        <Tooltip title={t('admin.promotions.publicHint')}>
                          <Chip size="small" color="primary" variant="outlined" label={t('admin.promotions.publicChip')} />
                        </Tooltip>
                      )}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      /booking?promo={p.slug}
                    </Typography>
                    {isOver(p) && (
                      <Typography variant="caption" color="warning.main" display="block">
                        {t('admin.promotions.over')}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{discountLabel(p)}</TableCell>
                  <TableCell>
                    {conditions(p).map((c) => (
                      <Typography key={c} variant="body2">
                        {c}
                      </Typography>
                    ))}
                  </TableCell>
                  <TableCell>{p._count.bookings}</TableCell>
                  <TableCell>
                    <Switch
                      size="small"
                      checked={p.isActive}
                      onChange={(e) => update.mutate({ id: p.id, patch: { isActive: e.target.checked } })}
                      inputProps={{ 'aria-label': t('admin.promotions.col.active') }}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title={t('admin.promotions.copyLink')}>
                      <IconButton size="small" onClick={() => copyLink(p.slug)}>
                        <LinkIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <IconButton size="small" onClick={() => openEdit(p)} aria-label={t('admin.promotions.edit')}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" onClick={() => onDelete(p)} aria-label={t('admin.promotions.delete')}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={dialogId !== undefined} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle>{dialogId ? t('admin.promotions.edit') : t('admin.promotions.add')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              label={t('admin.promotions.nameUk')}
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              error={show('title')}
              inputProps={{ maxLength: 120 }}
              autoFocus
            />
            <TextField
              label={t('admin.promotions.nameEn')}
              value={form.titleEn}
              onChange={(e) =>
                set({ titleEn: e.target.value, ...(form.slugTouched ? {} : { slug: slugify(e.target.value) }) })
              }
              error={show('titleEn')}
              inputProps={{ maxLength: 120 }}
            />
            <TextField
              label={t('admin.promotions.slug')}
              value={form.slug}
              onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''), slugTouched: true })}
              error={show('slug') || slugTaken}
              helperText={
                slugTaken
                  ? t('admin.promotions.slugTaken')
                  : form.slug
                    ? bookingLink(form.slug)
                    : t('admin.promotions.slugHint')
              }
              inputProps={{ maxLength: 60 }}
            />

            <Box>
              <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
                {t('admin.promotions.discount')}
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={form.discountType}
                  onChange={(_, v: DiscountType | null) => v && set({ discountType: v })}
                >
                  <ToggleButton value="PERCENT">{t('admin.promotions.type.percent')}</ToggleButton>
                  <ToggleButton value="FIXED">{t('admin.promotions.type.fixed')}</ToggleButton>
                </ToggleButtonGroup>
                <TextField
                  size="small"
                  type="number"
                  value={form.value}
                  onChange={(e) => set({ value: e.target.value })}
                  error={show('value')}
                  helperText={t(
                    form.discountType === 'PERCENT' ? 'admin.promotions.percentHint' : 'admin.promotions.fixedHint',
                  )}
                  inputProps={{ min: 1, max: form.discountType === 'PERCENT' ? 100 : undefined, step: 1 }}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        {form.discountType === 'PERCENT' ? '%' : price.currencyLabel}
                      </InputAdornment>
                    ),
                  }}
                  sx={{ maxWidth: 220 }}
                />
              </Stack>
            </Box>

            <Typography variant="subtitle2" pt={1}>
              {t('admin.promotions.conditions')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <DatePicker
                label={t('admin.promotions.checkInFrom')}
                value={form.validFrom}
                onChange={(v) => set({ validFrom: v })}
                slotProps={{ textField: { fullWidth: true }, field: { clearable: true } }}
              />
              <DatePicker
                label={t('admin.promotions.checkInTo')}
                value={form.validTo}
                minDate={form.validFrom ?? undefined}
                onChange={(v) => set({ validTo: v })}
                slotProps={{
                  textField: { fullWidth: true, error: show('validTo') },
                  field: { clearable: true },
                }}
              />
            </Stack>
            <TextField
              label={t('admin.promotions.minNights')}
              type="number"
              value={form.minNights}
              onChange={(e) => set({ minNights: e.target.value })}
              error={show('minNights')}
              helperText={t('admin.promotions.minNightsHint')}
              inputProps={{ min: 1, max: 60, step: 1 }}
              sx={{ maxWidth: 260 }}
            />
            <Box>
              <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
                {t('admin.promotions.checkInDays')}
              </Typography>
              <ToggleButtonGroup
                size="small"
                value={form.checkInDays}
                onChange={(_, days: number[]) => set({ checkInDays: days })}
                sx={{ flexWrap: 'wrap' }}
              >
                {WEEK_ORDER.map((d) => (
                  <ToggleButton key={d} value={d}>
                    {t(`admin.pricing.day.${DAY_KEYS[d]}`)}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
              <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                {t('admin.promotions.checkInDaysHint')}
              </Typography>
            </Box>

            <Typography variant="subtitle2" pt={1}>
              {t('admin.promotions.terms')}
            </Typography>
            <TextField
              label={t('admin.promotions.bodyUk')}
              value={form.body}
              onChange={(e) => set({ body: e.target.value })}
              multiline
              minRows={2}
              inputProps={{ maxLength: 2000 }}
            />
            <TextField
              label={t('admin.promotions.bodyEn')}
              value={form.bodyEn}
              onChange={(e) => set({ bodyEn: e.target.value })}
              multiline
              minRows={2}
              inputProps={{ maxLength: 2000 }}
            />
            <Box>
              <FormControlLabel
                control={<Switch checked={form.isPublic} onChange={(e) => set({ isPublic: e.target.checked })} />}
                label={t('admin.promotions.publicLabel')}
              />
              <Typography variant="caption" color="text.secondary" display="block">
                {t('admin.promotions.publicHint')}
              </Typography>
            </Box>
            <FormControlLabel
              control={<Switch checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} />}
              label={t('admin.promotions.activeLabel')}
            />
            {serverError && !slugTaken && <Alert severity="error">{t('admin.promotions.saveError')}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>{t('admin.pricing.cancel')}</Button>
          <Button variant="contained" onClick={save} disabled={mutation.isPending}>
            {t('admin.pricing.save')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
