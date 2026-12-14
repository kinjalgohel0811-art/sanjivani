import type { ModuleKey, Role } from '../types'

export const MODULE_LABEL: Record<ModuleKey, string> = {
  dashboard: 'Dashboard', patients: 'Patients', appointments: 'Appointments',
  opd: 'OPD', ipd: 'IPD', certificates: 'Certificates', referrals: 'Referring Doctors',
  billing: 'Billing', payments: 'Payments', products: 'Extra Charges',
  analytics: 'Reports & Analytics', staff: 'Staff', settings: 'Settings',
}
export const ALL_MODULES = Object.keys(MODULE_LABEL) as ModuleKey[]
export const DEFAULT_PERMISSIONS: Record<Role, ModuleKey[]> = {
  admin: ALL_MODULES,
  receptionist: ['dashboard', 'patients', 'appointments', 'opd', 'ipd', 'referrals', 'billing', 'payments', 'products'],
}
export const ADMIN_ONLY: ModuleKey[] = ['staff', 'settings', 'certificates']

/** Roles allowed to author clinical documents (prescriptions and case sheets). */
export const CLINICAL_ROLES: Role[] = ['admin']

export const canClinicalRole = (role?: Role): boolean => !!role && CLINICAL_ROLES.includes(role)
