import type { ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { Layout, Toasts } from './components/Layout'
import { Card } from './components/ui'
import { useStore } from './store/store'
import type { ModuleKey } from './types'
import Login from './modules/auth/Login'
import Dashboard from './modules/dashboard/Dashboard'
import PatientList from './modules/patients/PatientList'
import PatientProfile from './modules/patients/PatientProfile'
import Appointments from './modules/appointments/Appointments'
import Referrals, { ReferralDetail } from './modules/referrals/Referrals'
import OpdList from './modules/opd/OpdList'
import OpdVisitDetail from './modules/opd/OpdVisitDetail'
import Ipd from './modules/ipd/Ipd'
import AdmissionDetail from './modules/ipd/AdmissionDetail'
import Certificates from './modules/certificates/Certificates'
import CertificateEditor from './modules/certificates/CertificateEditor'
import Billing, { BillDetail } from './modules/billing/Billing'
import Payments from './modules/payments/Payments'
import Products from './modules/products/Products'
import Analytics from './modules/analytics/Analytics'
import Staff from './modules/staff/Staff'
import Settings from './modules/settings/Settings'
import PrescriptionEditor from './modules/prescriptions/PrescriptionEditor'
import CaseSheetEditor from './modules/prescriptions/CaseSheetEditor'
import DischargeSummaryEditor from './modules/prescriptions/DischargeSummaryEditor'

/** Blocks a route on module access, and optionally on the doctor-only clinical permission. */
function Guard({ module, clinical, children }: { module: ModuleKey; clinical?: boolean; children: ReactNode }) {
  const { can, canClinical } = useStore()
  if (!can(module)) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <ShieldAlert className="text-warning" />
          <p className="font-semibold">You don't have access to this module.</p>
          <Link to="/" className="text-primary">Back to your dashboard</Link>
        </div>
      </Card>
    )
  }
  if (clinical && !canClinical) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <ShieldAlert className="text-warning" />
          <p className="font-semibold">Only the doctor can open handwritten clinical records.</p>
          <Link to="/" className="text-primary">Back to your dashboard</Link>
        </div>
      </Card>
    )
  }
  return children
}

function Private() {
  const { user } = useStore()
  return user ? <Layout /> : <Navigate to="/login" replace />
}

export default function App() {
  const { loading } = useStore()
  const guard = (module: ModuleKey, page: ReactNode, clinical = false) => <Guard module={module} clinical={clinical}>{page}</Guard>
  // Wait for the saved session, so a reload does not bounce to the sign-in screen.
  if (loading) return <p className="grid min-h-screen place-items-center text-muted">Loading…</p>
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Private />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/patients" element={guard('patients', <PatientList />)} />
          <Route path="/patients/:id" element={guard('patients', <PatientProfile />)} />
          <Route path="/appointments" element={guard('appointments', <Appointments />)} />
          <Route path="/referrals" element={guard('referrals', <Referrals />)} />
          <Route path="/referrals/:id" element={guard('referrals', <ReferralDetail />)} />
          <Route path="/opd" element={guard('opd', <OpdList />)} />
          <Route path="/opd/:id" element={guard('opd', <OpdVisitDetail />)} />
          <Route path="/opd/:id/case-sheet" element={guard('opd', <CaseSheetEditor />, true)} />
          <Route path="/opd/:id/prescription" element={guard('opd', <PrescriptionEditor source="OPD" />, true)} />
          <Route path="/ipd" element={guard('ipd', <Ipd />)} />
          <Route path="/ipd/:id" element={guard('ipd', <AdmissionDetail />)} />
          <Route path="/ipd/:id/prescription" element={guard('ipd', <PrescriptionEditor source="IPD" />, true)} />
          <Route path="/ipd/:id/discharge-summary" element={guard('ipd', <DischargeSummaryEditor />, true)} />
          <Route path="/certificates" element={guard('certificates', <Certificates />, true)} />
          <Route path="/certificates/new" element={guard('certificates', <CertificateEditor />, true)} />
          <Route path="/certificates/:id" element={guard('certificates', <CertificateEditor />, true)} />
          <Route path="/billing" element={guard('billing', <Billing />)} />
          <Route path="/billing/:id" element={guard('billing', <BillDetail />)} />
          <Route path="/payments" element={guard('payments', <Payments />)} />
          <Route path="/products" element={guard('products', <Products />)} />
          <Route path="/analytics" element={guard('analytics', <Analytics />)} />
          <Route path="/staff" element={guard('staff', <Staff />)} />
          <Route path="/settings" element={guard('settings', <Settings />)} />
          <Route path="*" element={<Card>Page not found. <Link to="/" className="text-primary">Go to dashboard</Link></Card>} />
        </Route>
      </Routes>
      <Toasts />
    </BrowserRouter>
  )
}
