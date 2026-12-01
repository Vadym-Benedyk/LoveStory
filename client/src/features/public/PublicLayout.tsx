import { useEffect, useState } from 'react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Toolbar,
  Button,
  Box,
  Container,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import InstagramIcon from '@mui/icons-material/Instagram';
import FacebookIcon from '@mui/icons-material/Facebook';
import { BurgerIcon } from '@/shared/ui/BurgerIcon';
import { TikTokIcon } from '@/shared/ui/TikTokIcon';
import { useLanguage } from '@/i18n/LanguageContext';
import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { usePublicPromotions, useSiteContent } from '@/shared/api/queries';
import type { SocialNetwork } from '@/shared/types';
import styles from './PublicLayout.module.scss';
import { PromoStrip } from './PromoStrip';

const navLinks = [
  { key: 'nav.about', href: '/#about' },
  { key: 'nav.gallery', href: '/#gallery' },
  { key: 'nav.amenities', href: '/#amenities' },
  { key: 'nav.promotions', href: '/#promotions' }, // only while the home page has the section
  { key: 'nav.pricing', href: '/#pricing' },
  { key: 'nav.location', href: '/#location' },
  { key: 'nav.contact', href: '/#contact' },
];

// Links come from admin Settings; a network without a link is not shown.
const SOCIAL_NETWORKS: { key: SocialNetwork; label: string; icon: JSX.Element }[] = [
  { key: 'instagram', label: 'Instagram', icon: <InstagramIcon /> },
  { key: 'facebook', label: 'Facebook', icon: <FacebookIcon /> },
  { key: 'tiktok', label: 'TikTok', icon: <TikTokIcon /> },
];

const currentYear = new Date().getFullYear();

export function PublicLayout() {
  const navigate = useNavigate();
  // The Terms page is a plain document: no site header there.
  const location = useLocation();
  const hideHeader = location.pathname === '/terms';
  const { t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: content } = useSiteContent();
  // Same query as the home page Promotions section, so the link and the section come and go together.
  const { data: promotions } = usePublicPromotions();
  const links = navLinks.filter((l) => l.key !== 'nav.promotions' || (promotions?.length ?? 0) > 0);
  const socialLinks = SOCIAL_NETWORKS.flatMap((n) => {
    const href = content?.settings?.socialLinks?.[n.key];
    return href ? [{ ...n, href }] : [];
  });

  // Jump to #section links (also when the page is opened straight at /#pricing). Content above the
  // target (images, prices from the API) keeps changing the layout while loading, so keep the
  // target in place for a moment — until the user scrolls themselves.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    let active = true;
    const stop = () => {
      active = false;
    };
    const go = () => active && document.getElementById(id)?.scrollIntoView({ block: 'start' });
    go();
    const timers = [150, 400, 800, 1500, 2500].map((ms) => window.setTimeout(go, ms));
    const events = ['wheel', 'touchmove', 'keydown', 'mousedown'] as const;
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    return () => {
      stop();
      timers.forEach(clearTimeout);
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [location.pathname, location.hash]);

  const handleBrandClick = () => {
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={styles.shell}>
      {!hideHeader && (
        <AppBar
        position="sticky"
        color="transparent"
        elevation={0}
        className={styles.nav}
        // keep the AppBar (and the animated X) above the full-screen menu
        sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}
      >
        <Toolbar>
          <Typography
            variant="h6"
            component="button"
            onClick={handleBrandClick}
            className={styles.brand}
            sx={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
          >
            LoveStory
          </Typography>

          {/* desktop inline links */}
          <Box className={styles.links}>
            {links.map((l) => (
              <a key={l.href} href={l.href}>
                {t(l.key)}
              </a>
            ))}
          </Box>

          {/* desktop language switcher + CTA */}
          <Box sx={{ display: { xs: 'none', md: 'inline-flex' }, alignItems: 'center', gap: 1.5 }}>
            <LanguageSwitcher />
            <Button variant="contained" onClick={() => navigate('/booking')}>
              {t('cta.bookNow')}
            </Button>
          </Box>

          {/* mobile spacer to push burger to the right */}
          <Box sx={{ flex: 1, display: { xs: 'block', md: 'none' } }} />

          {/* mobile: navigation menu burger (replaces the CTA button) */}
          <IconButton
            color="inherit"
            edge="end"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            sx={{ display: { xs: 'inline-flex', md: 'none' }, color: 'text.primary', mr: '15px' }}
          >
            <BurgerIcon open={menuOpen} />
          </IconButton>
        </Toolbar>
        {/* Promotions for all guests; hidden while the full-screen menu is open (it would cover its top) */}
        <PromoStrip hidden={menuOpen} />
        </AppBar>
      )}

      {/* Mobile full-screen navigation menu */}
      {!hideHeader && (
        <Drawer
        variant="temporary"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          [`& .MuiDrawer-paper`]: {
            width: '100vw',
            maxWidth: '100%',
            boxSizing: 'border-box',
            bgcolor: 'background.paper',
          },
        }}
      >
        <Box
          sx={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            pt: 8,
            pb: 'calc(2rem + env(safe-area-inset-bottom))',
            px: 3,
          }}
        >
          <List
            sx={{
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              py: 2,
            }}
          >
            {links.map((l) => (
              <ListItemButton
                key={l.href}
                component="a"
                href={l.href}
                onClick={() => setMenuOpen(false)}
                sx={{ justifyContent: 'center', borderRadius: 2 }}
              >
                <ListItemText
                  primary={t(l.key)}
                  slotProps={{
                    primary: {
                      sx: {
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: '1.8rem',
                        textAlign: 'center',
                      },
                    },
                  }}
                />
              </ListItemButton>
            ))}
          </List>

          <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
            <LanguageSwitcher size="medium" />
          </Box>

          <Button
            variant="contained"
            size="large"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              navigate('/booking');
            }}
          >
            {t('cta.bookNow')}
          </Button>
        </Box>
        </Drawer>
      )}

      <main>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <Container>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <Typography variant="h5" className={styles.footerLogo}>
                LoveStory Riverside Retreat
              </Typography>
              <p>{t('footer.tagline')}</p>
            </div>

            {socialLinks.length > 0 && (
              <div className={styles.footerSocial}>
                <span className={styles.footerSocialLabel}>{t('footer.follow')}</span>
                <div className={styles.footerSocialIcons}>
                  {socialLinks.map((s) => (
                    <IconButton
                      key={s.key}
                      component="a"
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={s.label}
                      className={styles.footerSocialBtn}
                    >
                      {s.icon}
                    </IconButton>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={styles.footerBottom}>
            <RouterLink to="/terms" className={styles.footerLink}>
              {t('footer.terms')}
            </RouterLink>
            <span>© {currentYear} LoveStory Riverside Retreat. {t('footer.rights')}</span>
            <span>
             Produced by{' '}
              <a href="https://benedyk.pro" target="_blank" rel="noopener noreferrer">
                benedyk.pro
              </a>
            </span>
          </div>
        </Container>
      </footer>

      {/* Mobile sticky CTA — the conversion anchor on phones */}
      <div className={styles.mobileCta}>
        <Button fullWidth variant="contained" size="large" onClick={() => navigate('/booking')}>
          {t('cta.bookNow')}
        </Button>
      </div>
    </div>
  );
}
