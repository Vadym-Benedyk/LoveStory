// Home page "Promotions": the promotions for all guests (admin → Promotions → "For all guests"),
// switched on and not over. The section is left out when there are none. Each card's button opens
// the booking page with the promotion's link, which shows its terms next to the calendar.
import { Box, Button, Chip, Container, Grid, Paper, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { usePublicPromotions } from '@/shared/api/queries';
import { usePromotionText } from '@/shared/usePromotionText';
import styles from './HomePage.module.scss';

export function PromotionsSection() {
  const { t } = useLanguage();
  const { data: promotions } = usePublicPromotions();
  const text = usePromotionText();
  if (!promotions?.length) return null;

  return (
    <Container component="section" id="promotions" className={styles.section}>
      <Typography variant="h2" gutterBottom>
        {t('promotions.title')}
      </Typography>
      <Typography className={styles.lead} mb={3}>
        {t('promotions.lead')}
      </Typography>
      <Grid container spacing={3}>
        {promotions.map((p) => {
          const { title, body, discount, conditions } = text(p);
          return (
            <Grid key={p.slug} item xs={12} sm={6} md={4}>
              <Paper className={styles.promoCard} elevation={0}>
                <Typography className={styles.promoDiscount}>{discount}</Typography>
                <Typography variant="h5" component="h3">
                  {title}
                </Typography>
                {conditions.length > 0 && (
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                    {conditions.map((c) => (
                      <Chip key={c} label={c} size="small" variant="outlined" />
                    ))}
                  </Stack>
                )}
                {body && (
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>
                    {body}
                  </Typography>
                )}
                <Box sx={{ mt: 'auto', pt: 1 }}>
                  <Button component={RouterLink} to={`/booking?promo=${encodeURIComponent(p.slug)}`} variant="contained">
                    {t('promotions.cta')}
                  </Button>
                </Box>
              </Paper>
            </Grid>
          );
        })}
      </Grid>
    </Container>
  );
}
