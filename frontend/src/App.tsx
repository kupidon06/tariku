import { lazy, Suspense, useEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { BackofficeLayout } from "@/layouts/BackofficeLayout";
import { RequireAuth } from "@/components/RequireAuth";
import { useApplyTheme } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { useMuseums } from "@/lib/hooks";
import { Notice, Spinner } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import { MuseumCreatePage } from "@/pages/backoffice/MuseumCreatePage";
import { DashboardPage } from "@/pages/backoffice/DashboardPage";
import { ArtworksPage } from "@/pages/backoffice/ArtworksPage";
import { ArtworkAnalyticsPage } from "@/pages/backoffice/ArtworkAnalyticsPage";
import { ArtworkVisualSearchPage } from "@/pages/backoffice/ArtworkVisualSearchPage";
import { TeamPage } from "@/pages/backoffice/TeamPage";
import { InvitationAcceptPage } from "@/pages/InvitationAcceptPage";
import { PublicMuseumPage } from "@/public/PublicMuseumPage";
import { PublicMuseumLayout } from "@/public/PublicMuseumContext";
import { VisitRequestPage } from "@/public/VisitRequestPage";
import { TicketBookingPage } from "@/public/TicketBookingPage";
import { ActivityBookingPage } from "@/public/ActivityBookingPage";
import { PublicBookingPage } from "@/public/PublicBookingPage";
import { CmsDashboardPage } from "@/pages/backoffice/cms/CmsDashboardPage";
import { CmsPagesPage } from "@/pages/backoffice/cms/CmsPagesPage";
import { CmsMediaPage } from "@/pages/backoffice/cms/CmsMediaPage";
import { CmsBlocksPage } from "@/pages/backoffice/cms/CmsBlocksPage";
import { CmsTemplatesPage } from "@/pages/backoffice/cms/CmsTemplatesPage";
import { CmsNavigationPage } from "@/pages/backoffice/cms/CmsNavigationPage";
import { CmsRoutesPage } from "@/pages/backoffice/cms/CmsRoutesPage";

const ArtworkFormPage = lazy(() =>
  import("@/pages/backoffice/ArtworkFormPage").then((module) => ({ default: module.ArtworkFormPage })),
);
const CmsPageBuilderPage = lazy(() =>
  import("@/pages/backoffice/cms/CmsPageBuilderPage").then((module) => ({
    default: module.CmsPageBuilderPage,
  })),
);
const ArtworkARExperiencePage = lazy(() =>
  import("@/public/ArtworkARExperiencePage").then((module) => ({
    default: module.ArtworkARExperiencePage,
  })),
);
import { MuseumSettingsPage } from "@/pages/backoffice/MuseumSettingsPage";
import { AccessSettingsPage } from "@/pages/backoffice/AccessSettingsPage";
import { VisitRequestsPage } from "@/pages/backoffice/VisitRequestsPage";
import { BookingsPage } from "@/pages/backoffice/BookingsPage";
import { ActivitiesPage } from "@/pages/backoffice/ActivitiesPage";
import { TicketTypesPage } from "@/pages/backoffice/TicketTypesPage";
import { CheckInPage } from "@/pages/backoffice/CheckInPage";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  return null;
}

function HomeRedirect() {
  const { authenticated, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={authenticated ? "/backoffice" : "/login"} replace />;
}

function BackofficeIndexRedirect() {
  const { data: museums, isLoading, isError, error } = useMuseums();
  const { t } = useI18n();
  if (isLoading) return <Spinner label={t("Ouverture du backoffice…")} />;
  if (isError) {
    return (
      <Notice title={t("Backoffice indisponible")}>
        {error instanceof Error ? error.message : t("Impossible de charger vos musées.")}
      </Notice>
    );
  }
  if (!museums?.length) return <Navigate to="/onboarding" replace />;
  return <Navigate to={`/backoffice/museums/${museums[0].id}`} replace />;
}

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-screen place-items-center bg-surface-soft p-6">
      <div className="w-full max-w-md">
        <Notice title={t("Page introuvable")}>
          {t("Le lien est incorrect ou l'écran n'existe pas encore.")}
        </Notice>
        <a href="/backoffice" className="btn-primary mt-4">
          {t("Retour au backoffice")}
        </a>
      </div>
    </div>
  );
}

export default function App() {
  useApplyTheme();
  const { t } = useI18n();

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/invite/:token" element={<InvitationAcceptPage />} />
        <Route element={<PublicMuseumLayout />}>
          {/* Anciennes URL /m/<slug>/… conservées pour compatibilité. */}
          <Route path="/m/:museumSlug" element={<PublicMuseumPage />} />
          <Route
            path="/m/:museumSlug/ar"
            element={
              <Suspense fallback={<div className="grid h-[100dvh] place-items-center bg-[#05060a] text-xs font-medium text-white/55">{t("Ouverture de la reconnaissance…")}</div>}>
                <ArtworkARExperiencePage />
              </Suspense>
            }
          />
          <Route
            path="/m/:museumSlug/scan"
            element={
              <Suspense fallback={<div className="grid h-[100dvh] place-items-center bg-[#05060a] text-xs font-medium text-white/55">{t("Ouverture de la reconnaissance…")}</div>}>
                <ArtworkARExperiencePage />
              </Suspense>
            }
          />
          <Route path="/m/:museumSlug/visit" element={<VisitRequestPage />} />
          <Route path="/m/:museumSlug/tickets" element={<TicketBookingPage />} />
          <Route path="/m/:museumSlug/activities/:activitySlug" element={<ActivityBookingPage />} />
          <Route path="/m/:museumSlug/bookings/:reference" element={<PublicBookingPage />} />

          {/* URL propres sur le sous-domaine du musée. */}
          <Route path="/museum" element={<PublicMuseumPage />} />
          <Route
            path="/ar"
            element={
              <Suspense fallback={<div className="grid h-[100dvh] place-items-center bg-[#05060a] text-xs font-medium text-white/55">{t("Ouverture de la reconnaissance…")}</div>}>
                <ArtworkARExperiencePage />
              </Suspense>
            }
          />
          <Route
            path="/scan"
            element={
              <Suspense fallback={<div className="grid h-[100dvh] place-items-center bg-[#05060a] text-xs font-medium text-white/55">{t("Ouverture de la reconnaissance…")}</div>}>
                <ArtworkARExperiencePage />
              </Suspense>
            }
          />
          <Route path="/visit" element={<VisitRequestPage />} />
          <Route path="/tickets" element={<TicketBookingPage />} />
          <Route path="/activities/:activitySlug" element={<ActivityBookingPage />} />
          <Route path="/bookings/:reference" element={<PublicBookingPage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/onboarding"
          element={
            <RequireAuth>
              <MuseumCreatePage />
            </RequireAuth>
          }
        />
        <Route path="/backoffice/museums/new" element={<Navigate to="/onboarding" replace />} />
        <Route
          path="/backoffice/museums/:museumId/cms/pages/:pageId/builder"
          element={
            <RequireAuth>
              <Suspense fallback={<Spinner label={t("Ouverture du Page Builder…")} />}>
                <CmsPageBuilderPage />
              </Suspense>
            </RequireAuth>
          }
        />
        <Route
          path="/backoffice"
          element={
            <RequireAuth>
              <BackofficeLayout />
            </RequireAuth>
          }
        >
          <Route index element={<BackofficeIndexRedirect />} />
          <Route path="museums/:museumId" element={<DashboardPage />} />
          <Route path="museums/:museumId/cms" element={<CmsDashboardPage />} />
          <Route path="museums/:museumId/cms/pages" element={<CmsPagesPage />} />
          <Route path="museums/:museumId/cms/media" element={<CmsMediaPage />} />
          <Route path="museums/:museumId/cms/blocks" element={<CmsBlocksPage />} />
          <Route path="museums/:museumId/cms/templates" element={<CmsTemplatesPage />} />
          <Route path="museums/:museumId/cms/navigation" element={<CmsNavigationPage />} />
          <Route path="museums/:museumId/cms/routes" element={<CmsRoutesPage />} />
          <Route path="museums/:museumId/settings" element={<MuseumSettingsPage />} />
          <Route path="museums/:museumId/team" element={<TeamPage />} />
          <Route path="museums/:museumId/access" element={<AccessSettingsPage />} />
          <Route path="museums/:museumId/visit-requests" element={<VisitRequestsPage />} />
          <Route path="museums/:museumId/bookings" element={<BookingsPage />} />
          <Route path="museums/:museumId/activities" element={<ActivitiesPage />} />
          <Route path="museums/:museumId/ticket-types" element={<TicketTypesPage />} />
          <Route path="museums/:museumId/check-in" element={<CheckInPage />} />
          <Route path="museums/:museumId/artworks" element={<ArtworksPage />} />
          <Route path="museums/:museumId/visual-search" element={<ArtworkVisualSearchPage />} />
          <Route
            path="museums/:museumId/artworks/new"
            element={
              <Suspense fallback={<Spinner label={t("Ouverture de l'éditeur…")} />}>
                <ArtworkFormPage />
              </Suspense>
            }
          />
          <Route
            path="museums/:museumId/artworks/:artworkId"
            element={
              <Suspense fallback={<Spinner label={t("Ouverture de l'éditeur…")} />}>
                <ArtworkFormPage />
              </Suspense>
            }
          />
          <Route path="museums/:museumId/artworks/:artworkId/analytics" element={<ArtworkAnalyticsPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
