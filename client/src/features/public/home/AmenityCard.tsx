// One card of the "What makes it special" section. Also used as the live preview in admin → Content.
import { Paper, Typography } from '@mui/material';
import type { SvgIconComponent } from '@mui/icons-material';
import styles from './HomePage.module.scss';

export function AmenityCard({ Icon, title, body }: { Icon: SvgIconComponent; title: string; body: string }) {
  return (
    <Paper className={styles.amenityCard} elevation={0}>
      <span className={styles.amenityIcon}>
        <Icon />
      </span>
      <Typography variant="h6">{title}</Typography>
      <Typography variant="body2">{body}</Typography>
    </Paper>
  );
}
