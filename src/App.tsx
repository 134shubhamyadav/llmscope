/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { MotionConfig } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TelemetryProvider, useTelemetry } from './context/TelemetryContext';
import { Layout } from './components/Layout';
import { DocsModal } from './components/DocsModal';
import { MetricsPreviewModal } from './components/MetricsPreviewModal';
import { NAV_SECTION_ORDER, PageTransition } from './components/ui';
import { OverviewPage } from './pages/OverviewPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { ReliabilityPage } from './pages/ReliabilityPage';
import { ModelsPage } from './pages/ModelsPage';
import { ComparePage } from './pages/ComparePage';
import { RequestsPage } from './pages/RequestsPage';
import { TracesPage } from './pages/TracesPage';
import { LogsPage } from './pages/LogsPage';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

function WorkspaceRouter() {
  const { activeSection } = useTelemetry();
  const prevIndexRef = useRef<number>(NAV_SECTION_ORDER.indexOf(activeSection));
  const currentIndex = NAV_SECTION_ORDER.indexOf(activeSection);
  const direction: 1 | -1 = currentIndex >= prevIndexRef.current ? 1 : -1;

  useEffect(() => {
    prevIndexRef.current = currentIndex;
  }, [currentIndex]);

  const renderPage = () => {
    switch (activeSection) {
      case 'playground':
        return <PlaygroundPage />;
      case 'reliability':
        return <ReliabilityPage />;
      case 'models':
        return <ModelsPage />;
      case 'compare':
        return <ComparePage />;
      case 'requests':
        return <RequestsPage />;
      case 'traces':
        return <TracesPage />;
      case 'logs':
        return <LogsPage />;
      case 'alerts':
        return <AlertsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'overview':
      default:
        return <OverviewPage />;
    }
  };

  return (
    <PageTransition routeKey={activeSection} direction={direction}>
      {renderPage()}
    </PageTransition>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <TelemetryProvider>
          <Layout>
            <WorkspaceRouter />
          </Layout>
          <DocsModal />
          <MetricsPreviewModal />
        </TelemetryProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
