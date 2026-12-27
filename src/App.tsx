import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import { WorkspaceProvider } from './lib/workspace.tsx'
import { ToastProvider } from './components/Toast.tsx'
import { Layout } from './components/Layout.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { NewHandover } from './pages/NewHandover.tsx'
import { HandoverDetail } from './pages/HandoverDetail.tsx'
import { ReceiptPage } from './pages/ReceiptPage.tsx'
import { History } from './pages/History.tsx'
import { CloudPage } from './pages/CloudPage.tsx'

function NotFound() {
  return (
    <div className="page page-narrow">
      <div className="panel gate-panel">
        <h1>Page not found</h1>
        <p>The page you were looking for does not exist.</p>
        <Link to="/" className="btn btn-primary">
          Back to dashboard
        </Link>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <WorkspaceProvider>
      <ToastProvider>
        <HashRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/new" element={<NewHandover />} />
              <Route path="/handover/:id" element={<HandoverDetail />} />
              <Route path="/receipt/:id" element={<ReceiptPage />} />
              <Route path="/history" element={<History />} />
              <Route path="/cloud" element={<CloudPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Layout>
        </HashRouter>
      </ToastProvider>
    </WorkspaceProvider>
  )
}
