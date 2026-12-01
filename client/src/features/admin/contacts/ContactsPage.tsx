// Contacts: everything guests see in the site's Contact section and footer.
// Phone / email / address / map / social links are site settings (owner-only, shared by both
// languages); the note under the contacts is a per-language content block (`contact.note`).
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Link,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import type { AdminSettings } from '@/shared/types';
import { LANGS, type Lang } from '@/i18n/translations';
import { useLanguage } from '@/i18n/LanguageContext';
import { useToast } from '@/shared/ui/ToastProvider';
import {
  PhoneMaskInput,
  formatUaPhone,
  isCompleteUaPhone,
  isEmptyPhone,
  phoneToDigits,
} from '@/shared/ui/PhoneMaskInput';
import { useAuth } from '../auth/AuthContext';
import { apiError } from '../errors';
import { useAdminSettings, useContent, useContentActions, useSaveSettings } from '../api';

const NOTE_KEY = 'contact.note';

type Form = Pick<AdminSettings, 'phone' | 'email' | 'address' | 'mapEmbed'> & {
  instagram: string;
  facebook: string;
  tiktok: string;
};

const toForm = (s: AdminSettings): Form => ({
  phone: phoneToDigits(s.phone), // unmasked digits while editing
  email: s.email,
  address: s.address,
  mapEmbed: s.mapEmbed,
  instagram: s.socialLinks.instagram ?? '',
  facebook: s.socialLinks.facebook ?? '',
  tiktok: s.socialLinks.tiktok ?? '',
});

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}>
      <Typography variant="h6">{title}</Typography>
      {hint && (
        <Typography variant="body2" color="text.secondary" component="div" mt={0.5}>
          {hint}
        </Typography>
      )}
      <Stack spacing={2} mt={2}>
        {children}
      </Stack>
    </Paper>
  );
}

function ContactSettingsForm() {
  const { t } = useLanguage();
  const toast = useToast();
  const { data, isLoading } = useAdminSettings();
  const save = useSaveSettings();
  const [form, setForm] = useState<Form | null>(null);

  // (Re)seed on load and after save, so the normalized map URL replaces a pasted <iframe> snippet.
  useEffect(() => {
    if (data) setForm(toForm(data));
  }, [data]);

  if (isLoading || !form || !data) return <Typography>{t('admin.common.loading')}</Typography>;

  const { fieldErrors } = apiError(save.error);
  const fieldError = (name: string) => fieldErrors[name]?.[0];
  const field = (name: keyof Form) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }),
    fullWidth: true,
    error: Boolean(fieldError(name)),
  });

  const phoneUntouched = form.phone === phoneToDigits(data.phone);
  const phoneInvalid = !phoneUntouched && !isEmptyPhone(form.phone) && !isCompleteUaPhone(form.phone);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (phoneInvalid) return;
    save.mutate(
      {
        phone: phoneUntouched ? data.phone : isEmptyPhone(form.phone) ? '' : formatUaPhone(form.phone),
        email: form.email,
        address: form.address,
        mapEmbed: form.mapEmbed,
        socialLinks: { instagram: form.instagram, facebook: form.facebook, tiktok: form.tiktok },
      },
      {
        onSuccess: () => toast.success(t('admin.settings.saved')),
        onError: () => toast.error(t('admin.settings.saveError')),
      },
    );
  };

  return (
    <Box component="form" onSubmit={onSubmit} noValidate>
      <Stack spacing={3}>
        <Section title={t('admin.settings.contacts.title')} hint={t('admin.settings.contacts.hint')}>
          <TextField
            label={t('admin.settings.phone')}
            type="tel"
            {...field('phone')}
            slotProps={{
              input: { inputComponent: PhoneMaskInput as never },
              inputLabel: { shrink: true },
            }}
            error={phoneInvalid}
            helperText={phoneInvalid ? t('admin.settings.phoneInvalid') : t('admin.contacts.phoneHelp')}
          />
          <TextField
            label={t('admin.settings.email')}
            type="email"
            {...field('email')}
            helperText={fieldError('email') && t('admin.settings.invalidEmail')}
          />
          <TextField label={t('admin.settings.address')} multiline minRows={2} {...field('address')} />
        </Section>

        <Section title={t('admin.settings.map.title')} hint={t('admin.settings.map.hint')}>
          <TextField
            label={t('admin.settings.map.label')}
            multiline
            minRows={3}
            placeholder='<iframe src="https://www.google.com/maps/embed?pb=..." ...></iframe>'
            {...field('mapEmbed')}
            helperText={fieldError('mapEmbed') ? t('admin.settings.map.invalid') : t('admin.settings.map.help')}
          />
          {data.mapEmbedValid && (
            <Box
              component="iframe"
              src={data.mapEmbed}
              title={t('admin.settings.map.preview')}
              loading="lazy"
              sx={{ width: '100%', height: 240, border: 0, borderRadius: 2 }}
            />
          )}
        </Section>

        <Section title={t('admin.settings.social.title')} hint={t('admin.settings.social.hint')}>
          <TextField
            label="Instagram"
            placeholder="https://instagram.com/…"
            {...field('instagram')}
            helperText={fieldError('socialLinks') && t('admin.settings.social.invalid')}
          />
          <TextField label="Facebook" placeholder="https://facebook.com/…" {...field('facebook')} />
          <TextField label="TikTok" placeholder="https://tiktok.com/@…" {...field('tiktok')} />
        </Section>

        <Box>
          <Button type="submit" variant="contained" size="large" disabled={phoneInvalid || save.isPending}>
            {save.isPending ? t('admin.settings.saving') : t('admin.contacts.save')}
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}

function ContactNoteForm() {
  const { t } = useLanguage();
  const toast = useToast();
  const [locale, setLocale] = useState<Lang>('uk');
  const { data, isLoading } = useContent(locale);
  const { save } = useContentActions();
  const stored = data?.blocks.find((b) => b.key === NOTE_KEY)?.value ?? '';
  const [value, setValue] = useState('');

  useEffect(() => setValue(stored), [stored, locale]);

  const builtIn = t(NOTE_KEY);
  const onSave = () =>
    save.mutate(
      { locale, blocks: [{ key: NOTE_KEY, value }] },
      {
        onSuccess: () => toast.success(t('admin.content.saved')),
        onError: () => toast.error(t('admin.content.saveError')),
      },
    );

  return (
    <Section
      title={t('admin.contacts.note.title')}
      hint={
        <Stack spacing={1}>
          <span>{t('admin.contacts.note.hint')}</span>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip size="small" variant="outlined" label={t('admin.content.where.contact')} />
            <Link
              href="/#contact"
              target="_blank"
              rel="noopener"
              variant="body2"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
            >
              {t('admin.content.openSection')}
              <OpenInNewIcon sx={{ fontSize: 16 }} />
            </Link>
          </Stack>
        </Stack>
      }
    >
      <ToggleButtonGroup
        exclusive
        size="small"
        value={locale}
        onChange={(_, next: Lang | null) => next && setLocale(next)}
        sx={{ alignSelf: 'flex-start' }}
      >
        {LANGS.map((l) => (
          <ToggleButton key={l.code} value={l.code}>
            {l.short}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {isLoading ? (
        <Typography>{t('admin.common.loading')}</Typography>
      ) : (
        <TextField
          label={t('admin.content.field.contactNote')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={builtIn === NOTE_KEY ? undefined : builtIn}
          multiline
          minRows={3}
          fullWidth
        />
      )}
      <Box>
        <Button variant="outlined" disabled={isLoading || value === stored || save.isPending} onClick={onSave}>
          {save.isPending ? t('admin.content.saving') : t('admin.contacts.note.save')}
        </Button>
      </Box>
    </Section>
  );
}

export function ContactsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        {t('admin.contacts.title')}
      </Typography>
      <Alert severity="info" sx={{ mb: 3 }}>
        {t(isOwner ? 'admin.contacts.intro' : 'admin.contacts.ownerOnly')}
      </Alert>
      <Stack spacing={3}>
        {isOwner && <ContactSettingsForm />}
        <ContactNoteForm />
      </Stack>
    </Box>
  );
}
