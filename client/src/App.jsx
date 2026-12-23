import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PublicLayout } from '@/layouts/PublicLayout/PublicLayout';
import { AppLayout } from '@/layouts/AppLayout/AppLayout';
import { AuthFrame } from '@/sections/AuthShell/AuthFrame';
import { ProtectedRoute, PublicOnlyRoute } from '@/components/ProtectedRoute/ProtectedRoute';
import { PageLoader } from '@/components/Spinner/Spinner';
import { ScrollManager } from '@/components/ScrollManager/ScrollManager';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/i18n';
import { loadLegal } from '@/i18n/core';
import { preloadSiteInfo } from '@/services/siteInfo.service';

const Landing = lazy(() => import('@/pages/Landing/Landing'));
const Login = lazy(() => import('@/pages/Login/Login'));
const Register = lazy(() => import('@/pages/Register/Register'));
const Dashboard = lazy(() => import('@/pages/Dashboard/Dashboard'));
// Answering exam questions from memory: three a day, the list of a course, set-up, shared lists.
const Today = lazy(() => import('@/pages/Today/Today'));
const Course = lazy(() => import('@/pages/Course/Course'));
const Setup = lazy(() => import('@/pages/Setup/Setup'));
const RecallQuestion = lazy(() => import('@/pages/RecallQuestion/RecallQuestion'));
const LastDay = lazy(() => import('@/pages/LastDay/LastDay'));
const SharedList = lazy(() => import('@/pages/SharedList/SharedList'));
const Subject = lazy(() => import('@/pages/Subject/Subject'));
const MockExam = lazy(() => import('@/pages/MockExam/MockExam'));
const Account = lazy(() => import('@/pages/Account/Account'));
const NotFound = lazy(() => import('@/pages/NotFound/NotFound'));
const Search = lazy(() => import('@/pages/Search/Search'));
const Review = lazy(() => import('@/pages/Review/Review'));
const Print = lazy(() => import('@/pages/Print/Print'));
const CheatSheet = lazy(() => import('@/pages/CheatSheet/CheatSheet')); // R3-A
// W3 (#13 study groups, #14 admin panel)
const Groups = lazy(() => import('@/pages/Groups/Groups'));
const Group = lazy(() => import('@/pages/Group/Group'));
const JoinGroup = lazy(() => import('@/pages/JoinGroup/JoinGroup'));
const SharedSet = lazy(() => import('@/pages/SharedSet/SharedSet'));
const SetPractice = lazy(() => import('@/pages/SetPractice/SetPractice'));
const QuizRoom = lazy(() => import('@/pages/QuizRoom/QuizRoom'));
const Admin = lazy(() => import('@/pages/Admin/Admin'));
// R3-B: password reset, email verification, legal pages
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword/ResetPassword'));
const VerifyEmail = lazy(() => import('@/pages/VerifyEmail/VerifyEmail'));
// R3-D: the legal texts are their own chunk per language, loaded together with the page and the operator's contact.
const withLegalTexts = (load) => () => Promise.all([load(), loadLegal(), preloadSiteInfo()]).then(([page]) => page);
const Privacy = lazy(withLegalTexts(() => import('@/pages/Legal/Privacy')));
const Terms = lazy(withLegalTexts(() => import('@/pages/Legal/Terms')));

export default function App() {
  const t = useT();
  const { status } = useAuth();

  // The refresh cookie is checked once on load; wait for it so routes do not flash.
  if (status === 'loading') {
    return <PageLoader label={t('app.restoringSession')} fullScreen />;
  }

  return (
    <>
      <ScrollManager />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route element={<AuthFrame />}>
            <Route element={<PublicOnlyRoute />}>
              <Route path="login" element={<Login />} />
              <Route path="register" element={<Register />} />
            </Route>
            {/* R3-B: open signed in or out (email links; also the legal pages below) */}
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="verify-email" element={<VerifyEmail />} />
          </Route>
          <Route path="lists/:token" element={<SharedList />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="today" element={<Today />} />
            <Route path="courses" element={<Navigate to="/dashboard" replace />} />
            <Route path="setup" element={<Setup />} />
            <Route path="subjects/:subjectId" element={<Subject />} />
            <Route path="subjects/:subjectId/questions" element={<Course />} />
            <Route path="subjects/:subjectId/questions/:questionId" element={<RecallQuestion />} />
            <Route path="subjects/:subjectId/last-day" element={<LastDay />} />
            <Route path="account" element={<Account />} />
            <Route path="search" element={<Search />} />
            <Route path="groups" element={<Groups />} />
            <Route path="groups/:groupId" element={<Group />} />
            <Route path="groups/:groupId/sets/:setId" element={<SharedSet />} />
            <Route path="practice/:attemptId" element={<SetPractice />} />
            <Route path="rooms/:roomId" element={<QuizRoom />} />
            <Route path="join/:code" element={<JoinGroup />} />
            <Route path="admin" element={<Admin />} />
          </Route>
          <Route
            path="mock-exams/:mockExamId"
            element={
              <ErrorBoundary>
                <Suspense fallback={<PageLoader fullScreen />}>
                  <MockExam />
                </Suspense>
              </ErrorBoundary>
            }
          />
          <Route
            path="review"
            element={
              <ErrorBoundary>
                <Suspense fallback={<PageLoader fullScreen />}>
                  <Review />
                </Suspense>
              </ErrorBoundary>
            }
          />
          <Route
            path="subjects/:subjectId/print"
            element={
              <ErrorBoundary>
                <Suspense fallback={<PageLoader fullScreen />}>
                  <Print />
                </Suspense>
              </ErrorBoundary>
            }
          />
          {/* R3-A: one-page cheat sheet, outside the app chrome like the print view */}
          <Route
            path="subjects/:subjectId/cheatsheet"
            element={
              <ErrorBoundary>
                <Suspense fallback={<PageLoader fullScreen />}>
                  <CheatSheet />
                </Suspense>
              </ErrorBoundary>
            }
          />
        </Route>
      </Routes>
    </>
  );
}
