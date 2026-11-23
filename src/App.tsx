import { useEffect } from 'react';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { AccountProvider } from './lib/account';
import { PathProvider } from './lib/path';
import { ProgressProvider } from './lib/progress';
import { SyncProvider } from './lib/sync';
import { useRoute } from './lib/router';
import { Home } from './pages/Home';
import { LessonPage } from './pages/LessonPage';
import { TourPage } from './pages/TourPage';
import { findLesson } from './content';
import { Roadmap } from './pages/Roadmap';
import { SearchPage } from './pages/SearchPage';
import { ReviewPage } from './pages/ReviewPage';
import { ProjectPage, ProjectsPage } from './pages/ProjectsPage';
import { ProgressPage } from './pages/ProgressPage';
import { StudyPage } from './pages/StudyPage';
import { CoveragePage } from './pages/CoveragePage';
import { GoGuidePage } from './pages/GoGuidePage';
import { HealthPage } from './pages/HealthPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const route = useRoute();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  return (
    <PathProvider>
    <ProgressProvider>
    <AccountProvider>
    <SyncProvider>
      <AuthGate>
      <Layout>
        {route.name === 'home' ? <Home /> : null}
        {route.name === 'lesson' ? (findLesson(route.id)?.lesson.tour ? <TourPage id={route.id} /> : <LessonPage id={route.id} />) : null}
        {route.name === 'roadmap' ? <Roadmap /> : null}
        {route.name === 'study' ? <StudyPage /> : null}
        {route.name === 'review' ? <ReviewPage /> : null}
        {route.name === 'projects' ? <ProjectsPage /> : null}
        {route.name === 'project' ? <ProjectPage id={route.id} /> : null}
        {route.name === 'progress' ? <ProgressPage /> : null}
        {route.name === 'coverage' ? <CoveragePage /> : null}
        {route.name === 'goguide' ? <GoGuidePage topic={route.topic} /> : null}
        {route.name === 'health' ? <HealthPage /> : null}
        {route.name === 'settings' ? <SettingsPage /> : null}
        {route.name === 'search' ? <SearchPage query={route.query} /> : null}
      </Layout>
      </AuthGate>
    </SyncProvider>
    </AccountProvider>
    </ProgressProvider>
    </PathProvider>
  );
}
