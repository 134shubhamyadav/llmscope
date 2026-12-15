/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TelemetryProvider, useTelemetry } from './context/TelemetryContext';
import { Layout } from './components/Layout';
import { DocsModal } from './components/DocsModal';
import { MetricsPreviewModal } from './components/MetricsPreviewModal';
import { OverviewPage } from './pages/OverviewPage';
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

  switch (activeSection) {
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
}

export default function App() {
  return (
    <TelemetryProvider>
      <Layout>
        <WorkspaceRouter />
      </Layout>
      <DocsModal />
      <MetricsPreviewModal />
    </TelemetryProvider>
  );
}
