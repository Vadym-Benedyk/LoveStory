import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import type { AdminSettings } from '@/shared/types';
import { useLanguage } from '@/i18n/LanguageContext';
import { useToast } from '@/shared/ui/ToastProvider';
import { PasswordField } from '@/shared/ui/PasswordField';
import { useAuth } from '../auth/AuthContext';
import { apiError } from '../errors';
import { useAdminSettings, useChangePassword, useSaveSettings } from '../api';

// Phone, email, address, map and social links live on the Contacts page.
type Form = Pick<AdminSettings, 'notificationEmail' | 'notifyToSiteEmail'> & {
  capacity: string;
};

const toForm = (s: AdminSettings): Form => ({
  capacity: String(s.capacity),
  notificationEmail: s.notificationEmail,
  notifyToSiteEmail: s.notifyToSiteEmail,
});

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}>
      <Typography variant="h6">{title}</Typography>
      {hint && (
        <Typography variant="body2" color="text.secondary" mt={0.5}>
          {hint}
        </Typography>
      )}
      <Stack spacing={2} mt={2}>
        {children}
      </Stack>
    </Paper>
  );
}

function SiteSettingsForm() {
  const { t } = useLanguage();
  const toast = useToast();
  const { data, isLoading } = useAdminSettings();
  const save = useSaveSettings();
  const [form, setForm] = useState<Form | null>(null);

  // (Re)seed the form whenever the server copy changes (initial load and after save).
  useEffect(() => {
    if (data) setForm(toForm(data));
  }, [data]);

  if (isLoading || !form) return <Typography>{t('admin.common.loading')}</Typography>;

  const { fieldErrors } = apiError(save.error);
  const fieldError = (name: string) => fieldErrors[name]?.[0];
  const field = (name: keyof Form) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => {
      setForm({ ...form, [name]: e.target.value });
    },
    fullWidth: true,
    error: Boolean(fieldError(name)),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        capacity: Number(form.capacity),
        notificationEmail: form.notificationEmail,
        notifyToSiteEmail: form.notifyToSiteEmail,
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
        <Alert severity="info">
          {t('admin.settings.contactsMoved')}{' '}
          <Link component={RouterLink} to="/admin/contacts">
            «{t('admin.nav.contacts')}»
          </Link>
          .
        </Alert>

        <Section title={t('admin.settings.house.title')}>
          <TextField
            label={t('admin.settings.capacity')}
            type="number"
            slotProps={{ htmlInput: { min: 1, max: 50 } }}
            {...field('capacity')}
            fullWidth={false}
            sx={{ maxWidth: 220 }}
            helperText={fieldError('capacity') ? t('admin.settings.capacityInvalid') : t('admin.settings.capacityHelp')}
          />
        </Section>

        <Section title={t('admin.settings.notify.title')} hint={t('admin.settings.notify.hint')}>
          <FormControlLabel
            control={
              <Checkbox
                checked={form.notifyToSiteEmail}
                onChange={(e) => setForm({ ...form, notifyToSiteEmail: e.target.checked })}
              />
            }
            label={t('admin.settings.notifySame')}
          />
          {form.notifyToSiteEmail ? (
            <Typography variant="body2" color="text.secondary">
              {data?.email
                ? t('admin.settings.notifySameTo', { email: data.email })
                : t('admin.settings.notifySameEmpty')}
            </Typography>
          ) : (
            <TextField
              label={t('admin.settings.notificationEmail')}
              type="email"
              {...field('notificationEmail')}
              helperText={
                fieldError('notificationEmail')
                  ? t('admin.settings.invalidEmail')
                  : t('admin.settings.notificationEmailHelp')
              }
            />
          )}
        </Section>

        <Box>
          <Button type="submit" variant="contained" size="large" disabled={save.isPending}>
            {save.isPending ? t('admin.settings.saving') : t('admin.settings.save')}
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}

function ChangePasswordForm() {
  const { t } = useLanguage();
  const toast = useToast();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');

  const tooShort = next.length > 0 && next.length < 8;
  const mismatch = confirm.length > 0 && confirm !== next;
  const canSubmit = current && next.length >= 8 && confirm === next && !change.isPending;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setConfirm('');
          toast.success(t('admin.settings.password.changed'));
        },
        onError: (err) => {
          const code = apiError(err).code;
          toast.error(
            code === 'WRONG_PASSWORD'
              ? t('admin.settings.password.wrongCurrent')
              : code === 'RATE_LIMITED'
                ? t('admin.settings.password.rateLimited')
                : t('admin.settings.password.error'),
          );
        },
      },
    );
  };

  const { code } = apiError(change.error); // red outline on the field only; the message is a toast

  return (
    <Box component="form" onSubmit={onSubmit} noValidate>
      <Section title={t('admin.settings.password.title')} hint={t('admin.settings.password.hint')}>
        <PasswordField
          label={t('admin.settings.password.current')}
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          error={code === 'WRONG_PASSWORD'}
        />
        <PasswordField
          label={t('admin.settings.password.new')}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={tooShort}
          helperText={t('admin.settings.password.minLength')}
        />
        <PasswordField
          label={t('admin.settings.password.confirm')}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={mismatch}
          helperText={mismatch ? t('admin.settings.password.mismatch') : ' '}
        />
        <Box>
          <Button type="submit" variant="outlined" disabled={!canSubmit}>
            {t('admin.settings.password.submit')}
          </Button>
        </Box>
      </Section>
    </Box>
  );
}

export function SettingsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        {t('admin.settings.title')}
      </Typography>
      <Stack spacing={3}>
        {isOwner ? <SiteSettingsForm /> : <Alert severity="info">{t('admin.settings.ownerOnly')}</Alert>}
        <ChangePasswordForm />
      </Stack>
    </Box>
  );
}
