import { Routes, Route, Navigate } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { LoginPage } from './auth/LoginPage';
import { AdminLayout } from './AdminLayout';
import { DashboardPage } from './dashboard/DashboardPage';
import { StatisticsPage } from './statistics/StatisticsPage';
import { RequestsPage } from './requests/RequestsPage';
import { CalendarPage } from './calendar/CalendarPage';
import { BookingsPage } from './bookings/BookingsPage';
import { ContentPage } from './content/ContentPage';
import { ContactsPage } from './contacts/ContactsPage';
import { GalleryPage } from './gallery/GalleryPage';
import { PricingPage } from './pricing/PricingPage';
import { PromotionsPage } from './promotions/PromotionsPage';
import { ReviewsPage } from './reviews/ReviewsPage';
import { SettingsPage } from './settings/SettingsPage';

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  if (!user) return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

export default function AdminApp() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<LoginPage />} />
        <Route
          element={
            <Protected>
              <AdminLayout />
            </Protected>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="statistics" element={<StatisticsPage />} />
          <Route path="requests" element={<RequestsPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="bookings" element={<BookingsPage />} />
          <Route path="content" element={<ContentPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="gallery" element={<GalleryPage />} />
          <Route path="promotions" element={<PromotionsPage />} />
          <Route path="pricing" element={<PricingPage />} />
          <Route path="reviews" element={<ReviewsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
