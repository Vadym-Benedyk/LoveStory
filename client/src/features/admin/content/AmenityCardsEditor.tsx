// Admin → Content → "What makes it special": one block per card (icon, title, text) with a live
// preview of the card exactly as the home page renders it. Cards can be added and removed; the
// change is applied on "Save changes" together with the rest of the page.
import {
  Box,
  Button,
  IconButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useLanguage } from '@/i18n/LanguageContext';
import { AmenityCard } from '@/features/public/home/AmenityCard';
import {
  AMENITY_ICONS,
  MAX_AMENITY_CARDS,
  amenityFieldKey,
  amenityIcon,
  defaultAmenityIcon,
} from '@/features/public/home/amenities';

export function AmenityCardsEditor({
  cards,
  values,
  onChange,
  onAdd,
  onRemove,
  builtIn,
}: {
  cards: string[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  builtIn: (key: string) => string | undefined;
}) {
  const { t, lang } = useLanguage();

  return (
    <Stack spacing={2} mt={3}>
      {cards.length === 0 && <Typography color="text.secondary">{t('admin.content.amenities.empty')}</Typography>}
      {cards.map((card, i) => {
        const titleKey = amenityFieldKey(card, 'title');
        const bodyKey = amenityFieldKey(card, 'body');
        const iconKey = amenityFieldKey(card, 'icon');
        const icon = values[iconKey] || defaultAmenityIcon(card);
        return (
          <Paper key={card} variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
              <Typography variant="subtitle1" fontWeight={600}>
                {t('admin.content.amenities.card', { n: i + 1 })}
              </Typography>
              <Tooltip title={t('admin.content.amenities.remove')}>
                <IconButton aria-label={t('admin.content.amenities.remove')} onClick={() => onRemove(card)}>
                  <DeleteOutlineIcon />
                </IconButton>
              </Tooltip>
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems={{ md: 'flex-start' }}>
              <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
                <TextField
                  select
                  label={t('admin.content.amenities.icon')}
                  value={icon}
                  onChange={(e) => onChange(iconKey, e.target.value)}
                  helperText={t('admin.content.amenities.iconShared')}
                  slotProps={{
                    select: {
                      renderValue: (v) => {
                        const opt = AMENITY_ICONS[v as string];
                        if (!opt) return null;
                        return (
                          <Stack direction="row" spacing={1.5} alignItems="center">
                            <opt.Icon fontSize="small" />
                            <span>{opt.label[lang]}</span>
                          </Stack>
                        );
                      },
                      MenuProps: { slotProps: { paper: { sx: { maxHeight: 360 } } } },
                    },
                  }}
                  sx={{ maxWidth: 320 }}
                >
                  {Object.entries(AMENITY_ICONS).map(([key, opt]) => (
                    <MenuItem key={key} value={key}>
                      <ListItemIcon>
                        <opt.Icon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText primary={opt.label[lang]} />
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label={t('admin.content.amenities.title')}
                  value={values[titleKey] ?? ''}
                  onChange={(e) => onChange(titleKey, e.target.value)}
                  placeholder={builtIn(titleKey)}
                  fullWidth
                />
                <TextField
                  label={t('admin.content.amenities.body')}
                  value={values[bodyKey] ?? ''}
                  onChange={(e) => onChange(bodyKey, e.target.value)}
                  placeholder={builtIn(bodyKey)}
                  multiline
                  minRows={2}
                  fullWidth
                />
              </Stack>
              <Box sx={{ width: { xs: '100%', md: 270 }, flexShrink: 0 }}>
                <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                  {t('admin.content.amenities.preview')}
                </Typography>
                <Box sx={{ maxWidth: 270, mx: { xs: 'auto', md: 0 } }}>
                  <AmenityCard
                    Icon={amenityIcon(card, icon)}
                    title={values[titleKey] || builtIn(titleKey) || ''}
                    body={values[bodyKey] || builtIn(bodyKey) || ''}
                  />
                </Box>
              </Box>
            </Stack>
          </Paper>
        );
      })}
      <Box>
        <Button startIcon={<AddIcon />} onClick={onAdd} disabled={cards.length >= MAX_AMENITY_CARDS}>
          {t('admin.content.amenities.add')}
        </Button>
        <Typography variant="body2" color="text.secondary" mt={0.5}>
          {t('admin.content.amenities.saveHint', { max: MAX_AMENITY_CARDS })}
        </Typography>
      </Box>
    </Stack>
  );
}
