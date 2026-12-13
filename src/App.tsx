/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { VeilopsProvider, useVeilops } from './context/VeilopsContext';
import { Layout } from './components/Layout';
import { AuthModal } from './components/AuthModal';
import { OverviewPage } from './pages/OverviewPage';
import { InfrastructurePage } from './pages/InfrastructurePage';
import { CollectorsPage } from './pages/CollectorsPage';
import { AiInsightsPage } from './pages/AiInsightsPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { DataProtectionPage } from './pages/DataProtectionPage';
import { ActivityAuditPage } from './pages/ActivityAuditPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';

function ActivePageView() {
  const { currentPage } = useVeilops();

  switch (currentPage) {
    case 'overview':
      return <OverviewPage />;
    case 'infrastructure':
      return <InfrastructurePage />;
    case 'collectors':
      return <CollectorsPage />;
    case 'ai-insights':
      return <AiInsightsPage />;
    case 'incidents':
      return <IncidentsPage />;
    case 'privacy':
      return <PrivacyPage />;
    case 'data-protection':
      return <DataProtectionPage />;
    case 'activity-audit':
      return <ActivityAuditPage />;
    case 'organizations':
      return <OrganizationsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'admin':
      return <AdminPage />;
    default:
      return <OverviewPage />;
  }
}

export default function App() {
  return (
    <VeilopsProvider>
      <Layout>
        <ActivePageView />
      </Layout>
      <AuthModal />
    </VeilopsProvider>
  );
}
