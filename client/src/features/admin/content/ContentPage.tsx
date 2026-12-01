import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Link,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { LANGS, translations, type Lang } from '@/i18n/translations';
import { TEXT_COLORS, TEXT_FONTS, isHexColor, loadTextFonts } from '@/features/public/home/textStyle';
import { useLanguage } from '@/i18n/LanguageContext';
import { useToast } from '@/shared/ui/ToastProvider';
import { TERMS, TERMS_KEY, serializeTerms } from '@/features/public/terms/termsContent';
import {
  AMENITIES_LIST_KEY,
  amenityFieldKey,
  isAmenityBlockKey,
  isBuiltInAmenity,
  newAmenityId,
  parseAmenityCards,
} from '@/features/public/home/amenities';
import { AmenityCardsEditor } from './AmenityCardsEditor';
import { useContent, useContentActions, type ContentBlockRow } from '../api';

// Known, human-labeled fields the site currently reads (see server/prisma/seed.ts
// defaultContent). Anything else stored under a different key still shows up below,
// in the "Other fields" section, so nothing the owner has saved is ever hidden.
const KNOWN_FIELDS: {
  key: string;
  labelKey: string;
  multiline?: boolean;
  rows?: number;
  helperKey?: string;
  style?: 'font' | 'color';
  group: string;
  groupKey: string;
}[] = [
  {
    key: 'hero.headline',
    labelKey: 'admin.content.field.heroHeadline',
    group: 'hero',
    groupKey: 'admin.content.group.hero',
  },
  {
    key: 'hero.subheadline',
    labelKey: 'admin.content.field.heroSubheadline',
    multiline: true,
    group: 'hero',
    groupKey: 'admin.content.group.hero',
  },
  ...(['headline', 'subheadline'] as const).flatMap((k) => [
    {
      key: `hero.${k}.font`,
      labelKey: 'admin.content.style.font',
      style: 'font' as const,
      group: 'hero',
      groupKey: 'admin.content.group.hero',
    },
    {
      key: `hero.${k}.color`,
      labelKey: 'admin.content.style.color',
      style: 'color' as const,
      group: 'hero',
      groupKey: 'admin.content.group.hero',
    },
  ]),
  {
    key: 'about.title',
    labelKey: 'admin.content.field.aboutTitle',
    group: 'about',
    groupKey: 'admin.content.group.about',
  },
  {
    key: 'about.body',
    labelKey: 'admin.content.field.aboutBody',
    multiline: true,
    group: 'about',
    groupKey: 'admin.content.group.about',
  },
  {
    key: 'amenities.title',
    labelKey: 'admin.content.field.amenitiesTitle',
    group: 'amenities',
    groupKey: 'admin.content.group.amenities',
  },
  // The cards of this section are dynamic (add / remove): see AmenityCardsEditor and `cards` below.
  {
    key: TERMS_KEY,
    labelKey: 'admin.content.field.termsBody',
    helperKey: 'admin.content.field.termsHelp',
    multiline: true,
    rows: 24,
    group: 'terms',
    groupKey: 'admin.content.group.terms',
  },
  // Prices section: stay terms shown under the price tables
  ...(['payment', 'times', 'deposit', 'guests', 'pets', 'parties'] as const).map((k) => ({
    key: `pricing.terms.${k}`,
    labelKey: `pricing.terms.${k}`,
    multiline: true,
    group: 'pricing',
    groupKey: 'admin.content.group.pricing',
  })),
];
// `contact.note` is edited on the Contacts page — keep it out of "Other fields" here.
const KNOWN_KEYS = new Set([...KNOWN_FIELDS.map((f) => f.key), 'contact.note']);
// Fields that can have a font / colour override (so far only the hero, text on top of a photo).
const STYLED = new Set(['hero.headline', 'hero.subheadline']);

// Text fields prefilled with the text the site currently shows (instead of starting empty).
const PREFILLED = new Set([...STYLED, 'about.title', 'about.body', 'amenities.title']);

// One tab per block of fields. `path` + `anchor` say where it appears on the public site;
// `hintKey` points to related things that are edited elsewhere in the admin.
const SECTIONS: {
  group: string;
  path: string;
  whereKey: string;
  anchor?: string;
  hintKey?: string;
}[] = [
  { group: 'hero', path: '/', whereKey: 'admin.content.where.hero' },
  {
    group: 'about',
    path: '/',
    whereKey: 'admin.content.where.about',
    anchor: 'about',
  },
  {
    group: 'amenities',
    path: '/',
    whereKey: 'admin.content.where.amenities',
    anchor: 'amenities',
  },
  {
    group: 'pricing',
    path: '/',
    whereKey: 'admin.content.where.pricing',
    anchor: 'pricing',
    hintKey: 'admin.content.hint.pricing',
  },
  { group: 'terms', path: '/terms', whereKey: 'admin.content.where.terms' },
];
const OTHER_TAB = 'other';
const TAB_IDS = [...SECTIONS.map((s) => s.group), OTHER_TAB];

type CustomRow = { id: string; key: string; value: string; existing: boolean };
let customRowSeq = 0;
const newCustomRow = (key = '', value = '', existing = false): CustomRow => ({
  id: `row-${++customRowSeq}`,
  key,
  value,
  existing,
});

export function ContentPage() {
  const { t } = useLanguage();
  // The font menu shows each font in itself, so here (admin only) all of them are loaded.
  useEffect(() => loadTextFonts(TEXT_FONTS.map((f) => f.key)), []);
  // Text the site shows while the field is empty (built-in translation), used as a placeholder.
  const builtIn = (key: string) => {
    if (key === TERMS_KEY) return undefined;
    const k = key.startsWith('pricing.terms.') ? `${key}.text` : key;
    return translations[locale][k] || undefined;
  };
  const toast = useToast();
  const [locale, setLocale] = useState<Lang>('uk');
  const { data, isLoading } = useContent(locale);
  const { save, remove } = useContentActions();

  const [values, setValues] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<CustomRow[]>([]);
  const [dirty, setDirty] = useState(false);
  // "What makes it special" cards: ids in display order, and ids removed since the last save
  // (their texts are deleted in every language on save).
  const [cards, setCards] = useState<string[]>([]);
  const [removedCards, setRemovedCards] = useState<string[]>([]);
  // Current tab lives in the URL (?tab=about) so a reload or a shared link keeps it.
  const [params, setParams] = useSearchParams();
  const tab = TAB_IDS.includes(params.get('tab') ?? '') ? params.get('tab')! : TAB_IDS[0];
  const setTab = (next: string) =>
    setParams(
      (p) => {
        p.set('tab', next);
        return p;
      },
      { replace: true },
    );

  // Reseed the working draft whenever the locale changes or fresh data arrives.
  useEffect(() => {
    if (!data) return;
    const byKey = new Map(data.blocks.map((b: ContentBlockRow) => [b.key, b.value]));
    const cardIds = parseAmenityCards(byKey.get(AMENITIES_LIST_KEY));
    // Built-in cards start from the text the site shows; new ones from what was saved (or empty).
    const cardValues = cardIds.flatMap((id) =>
      (['title', 'body', 'icon'] as const).map((part) => {
        const key = amenityFieldKey(id, part);
        const fallback = part !== 'icon' && isBuiltInAmenity(id) ? (translations[locale][key] ?? '') : '';
        return [key, byKey.get(key) || fallback] as const;
      }),
    );
    setCards(cardIds);
    setRemovedCards([]);
    setValues(
      Object.fromEntries([
        ...cardValues,
        ...KNOWN_FIELDS.map((f) => [
          f.key,
          // Terms start from the built-in text so the owner edits it instead of writing from scratch.
          byKey.get(f.key) ||
            (f.key === TERMS_KEY
              ? serializeTerms(TERMS[locale])
              : PREFILLED.has(f.key)
                ? (translations[locale][f.key] ?? '')
                : ''),
        ]),
      ]),
    );
    setCustom(
      data.blocks
        .filter((b) => !KNOWN_KEYS.has(b.key) && !isAmenityBlockKey(b.key))
        .map((b) => newCustomRow(b.key, b.value, true)),
    );
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, locale]);

  const handleLocale = (_: unknown, next: Lang | null) => {
    if (next) setLocale(next);
  };

  const setKnown = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setDirty(true);
  };

  const setCustomField = (id: string, patch: Partial<CustomRow>) => {
    setCustom((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setDirty(true);
  };

  const addCustomRow = () => setCustom((rows) => [...rows, newCustomRow()]);

  const removeCustomRow = (row: CustomRow) => {
    setCustom((rows) => rows.filter((r) => r.id !== row.id));
    setDirty(true);
    if (row.existing && row.key) remove.mutate({ key: row.key, locale });
  };

  const addCard = () => {
    const id = newAmenityId();
    setCards((c) => [...c, id]);
    setValues((v) => ({ ...v, [amenityFieldKey(id, 'title')]: '', [amenityFieldKey(id, 'body')]: '' }));
    setDirty(true);
  };

  const removeCard = (id: string) => {
    setCards((c) => c.filter((x) => x !== id));
    setRemovedCards((r) => [...r, id]);
    setValues((v) => {
      const next = { ...v };
      for (const part of ['title', 'body', 'icon'] as const) delete next[amenityFieldKey(id, part)];
      return next;
    });
    setDirty(true);
  };

  const handleSave = () => {
    const listBlock = { key: AMENITIES_LIST_KEY, value: JSON.stringify(cards) };
    const blocks = [
      ...Object.entries(values).map(([key, value]) => ({ key, value })),
      listBlock,
      ...custom.filter((r) => r.key.trim()).map((r) => ({ key: r.key.trim(), value: r.value })),
    ];
    // The card list and the card icons are the same in every language: write them to the other
    // locales too. A card's title / text in another language is filled in when that language is edited.
    const shared = [
      listBlock,
      ...cards.map((id) => ({ key: amenityFieldKey(id, 'icon'), value: values[amenityFieldKey(id, 'icon')] ?? '' })),
    ];
    const removals = removedCards.flatMap((id) =>
      (['title', 'body', 'icon'] as const).flatMap((part) =>
        LANGS.map((l) => ({ key: amenityFieldKey(id, part), locale: l.code })),
      ),
    );
    const others = LANGS.filter((l) => l.code !== locale);
    save
      .mutateAsync({ locale, blocks })
      .then(() => Promise.all(others.map((l) => save.mutateAsync({ locale: l.code, blocks: shared }))))
      .then(() => Promise.all(removals.map((r) => remove.mutateAsync(r))))
      .then(
        () => {
          setDirty(false);
          toast.success(t('admin.content.saved'));
        },
        () => toast.error(t('admin.content.saveError')),
      );
  };

  return (
    <>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ sm: 'center' }}
        spacing={2}
        mb={3}
      >
        <Typography variant="h4">{t('admin.content.title')}</Typography>
        <ToggleButtonGroup exclusive size="small" value={locale} onChange={handleLocale}>
          {LANGS.map((l) => (
            <ToggleButton key={l.code} value={l.code}>
              {l.short}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>

      <Alert severity="info" sx={{ mb: 3 }}>
        {t('admin.content.infoBanner', {
          lang: LANGS.find((l) => l.code === locale)?.label ?? locale,
        })}
      </Alert>

      {isLoading ? (
        <Typography>{t('admin.common.loading')}</Typography>
      ) : (
        <Stack spacing={3}>
          <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Tabs
              value={tab}
              onChange={(_, next: string) => setTab(next)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              aria-label={t('admin.content.title')}
            >
              {SECTIONS.map((sec) => (
                <Tab
                  key={sec.group}
                  value={sec.group}
                  label={t(KNOWN_FIELDS.find((f) => f.group === sec.group)!.groupKey)}
                  id={`content-tab-${sec.group}`}
                  aria-controls={`content-panel-${sec.group}`}
                />
              ))}
              <Tab
                value={OTHER_TAB}
                label={t('admin.content.otherFields')}
                id={`content-tab-${OTHER_TAB}`}
                aria-controls={`content-panel-${OTHER_TAB}`}
              />
            </Tabs>
          </Box>

          {SECTIONS.filter((sec) => sec.group === tab).map((sec) => (
            <Paper
              key={sec.group}
              role="tabpanel"
              id={`content-panel-${sec.group}`}
              aria-labelledby={`content-tab-${sec.group}`}
              elevation={0}
              sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}
            >
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Chip size="small" variant="outlined" label={t(sec.whereKey)} />
                <Link
                  href={sec.anchor ? `${sec.path}#${sec.anchor}` : sec.path}
                  target="_blank"
                  rel="noopener"
                  variant="body2"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                  }}
                >
                  {t(sec.anchor ? 'admin.content.openSection' : 'admin.content.openPage')}
                  <OpenInNewIcon sx={{ fontSize: 16 }} />
                </Link>
              </Stack>
              {sec.hintKey && (
                <Typography variant="body2" color="text.secondary" mt={1}>
                  {t(sec.hintKey)}
                </Typography>
              )}
              <Stack spacing={2} mt={2}>
                {KNOWN_FIELDS.filter((f) => f.group === sec.group && !f.style).map((f) => (
                  <Stack key={f.key} spacing={1}>
                    <TextField
                      label={t(f.labelKey)}
                      value={values[f.key] ?? ''}
                      onChange={(e) => setKnown(f.key, e.target.value)}
                      multiline={f.multiline}
                      minRows={f.multiline ? (f.rows ?? 3) : undefined}
                      helperText={f.helperKey ? t(f.helperKey) : undefined}
                      placeholder={builtIn(f.key)}
                      fullWidth
                    />
                    {KNOWN_FIELDS.some((x) => x.key === `${f.key}.font`) && (
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
                        <TextField
                          select
                          size="small"
                          label={t('admin.content.style.font')}
                          value={values[`${f.key}.font`] ?? ''}
                          onChange={(e) => setKnown(`${f.key}.font`, e.target.value)}
                          sx={{ minWidth: 220 }}
                          slotProps={{
                            inputLabel: { shrink: true },
                            select: { displayEmpty: true },
                          }}
                        >
                          <MenuItem value="">{t('admin.content.style.default')}</MenuItem>
                          {TEXT_FONTS.map((o) => (
                            <MenuItem key={o.key} value={o.key} sx={{ fontFamily: o.css }}>
                              {o.label}
                            </MenuItem>
                          ))}
                        </TextField>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="body2" color="text.secondary">
                            {t('admin.content.style.color')}
                          </Typography>
                          {TEXT_COLORS.map((c) => (
                            <Tooltip key={c.value} title={c.label}>
                              <Box
                                component="button"
                                type="button"
                                aria-label={c.label}
                                onClick={() => setKnown(`${f.key}.color`, c.value)}
                                sx={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: '50%',
                                  bgcolor: c.value,
                                  cursor: 'pointer',
                                  border: '2px solid',
                                  borderColor:
                                    (values[`${f.key}.color`] ?? '').toLowerCase() === c.value
                                      ? 'primary.main'
                                      : 'divider',
                                }}
                              />
                            </Tooltip>
                          ))}
                          <input
                            type="color"
                            aria-label={t('admin.content.style.color')}
                            value={isHexColor(values[`${f.key}.color`] ?? '') ? values[`${f.key}.color`] : '#fbf8f1'}
                            onChange={(e) => setKnown(`${f.key}.color`, e.target.value)}
                            style={{
                              width: 34,
                              height: 30,
                              padding: 0,
                              border: 0,
                              background: 'none',
                              cursor: 'pointer',
                            }}
                          />
                          <Button
                            size="small"
                            disabled={!values[`${f.key}.font`] && !values[`${f.key}.color`]}
                            onClick={() => {
                              setKnown(`${f.key}.font`, '');
                              setKnown(`${f.key}.color`, '');
                            }}
                          >
                            {t('admin.content.style.reset')}
                          </Button>
                        </Stack>
                      </Stack>
                    )}
                  </Stack>
                ))}
              </Stack>
              {sec.group === 'amenities' && (
                <AmenityCardsEditor
                  cards={cards}
                  values={values}
                  onChange={setKnown}
                  onAdd={addCard}
                  onRemove={removeCard}
                  builtIn={builtIn}
                />
              )}
            </Paper>
          ))}

          {tab === OTHER_TAB && (
            <Paper
              role="tabpanel"
              id={`content-panel-${OTHER_TAB}`}
              aria-labelledby={`content-tab-${OTHER_TAB}`}
              elevation={0}
              sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}
            >
              <Stack direction="row" justifyContent="flex-end" alignItems="center">
                <Button size="small" startIcon={<AddIcon />} onClick={addCustomRow}>
                  {t('admin.content.addField')}
                </Button>
              </Stack>
              {custom.length === 0 ? (
                <Typography color="text.secondary" mt={1}>
                  {t('admin.content.noCustom')}
                </Typography>
              ) : (
                <Stack spacing={2} mt={2}>
                  {custom.map((row) => (
                    <Stack key={row.id} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                      <TextField
                        label={t('admin.content.key')}
                        value={row.key}
                        onChange={(e) => setCustomField(row.id, { key: e.target.value })}
                        sx={{ width: { sm: 220 } }}
                        placeholder="e.g. amenities.wildlife"
                      />
                      <TextField
                        label={t('admin.content.value')}
                        value={row.value}
                        onChange={(e) => setCustomField(row.id, { value: e.target.value })}
                        multiline
                        minRows={1}
                        fullWidth
                      />
                      <IconButton
                        aria-label={t('admin.content.removeField')}
                        onClick={() => removeCustomRow(row)}
                        sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}
                      >
                        <DeleteOutlineIcon />
                      </IconButton>
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>
          )}

          <Divider />

          <Stack direction="row" spacing={2} alignItems="center">
            <Button variant="contained" size="large" disabled={!dirty || save.isPending} onClick={handleSave}>
              {save.isPending ? t('admin.content.saving') : t('admin.content.save')}
            </Button>
          </Stack>
        </Stack>
      )}
    </>
  );
}
