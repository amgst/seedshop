import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Layout } from './components/Layout.tsx';
import { ConnectStoreModal } from './components/ConnectStoreModal.tsx';
import { ImportProgressModal } from './components/ImportProgressModal.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ProductLibraryPage } from './pages/ProductLibraryPage.tsx';
import { StoreTemplatesPage } from './pages/StoreTemplatesPage.tsx';
import { ImportHistoryPage } from './pages/ImportHistoryPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/library" element={<ProductLibraryPage />} />
              <Route path="/templates" element={<StoreTemplatesPage />} />
              <Route path="/history" element={<ImportHistoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
          <ConnectStoreModal />
          <ImportProgressModal />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
