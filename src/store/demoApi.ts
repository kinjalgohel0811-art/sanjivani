import type { DB } from '../types'
import type { Api } from './api'
import {
  addBillItem, addPayment, addReferralPayout, addRefund, adjustStock, reversePayment, cancelAppointment, changeOwnPassword, dischargeAdmission, removeBillItem, setFollowUp, saveCharge, setChargeActive,
  resetPassword, saveAdmission, saveAppointment, saveBed, saveCertificate, saveOpdVisit, savePatient, savePrescription,
  saveProduct, saveReferringDoctor, saveSettings, saveStaff, saveWard, setAppointmentStatus, setBillDiscount, setOpdStatus,
  setProductActive, setReferralCut, setStaffActive, startOpdVisit,
} from './actions'

type Commit = <T>(fn: (draft: DB) => T) => T

/** Changes applied to the sample data kept in this browser. */
export const demoApi = (commit: Commit, userId: () => string): Api => {
  const run = (fn: (d: DB, me: string) => void) => {
    commit((d) => fn(d, userId()))
    return Promise.resolve(true as const)
  }
  return {
    savePatient: async (input) => commit((d) => savePatient(d, input)),
    saveAppointment: async (input) => commit((d) => saveAppointment(d, userId(), input)),
    setAppointmentStatus: (id, status) => run((d, me) => setAppointmentStatus(d, me, id, status)),
    cancelAppointment: (id) => run((d, me) => cancelAppointment(d, me, id)),
    saveReferringDoctor: (input, id) => run((d, me) => saveReferringDoctor(d, me, input, id)),
    setReferralCut: (doctorId, percent, flat) => run((d, me) => setReferralCut(d, me, doctorId, percent, flat)),
    addReferralPayout: (input) => run((d, me) => addReferralPayout(d, me, input)),
    startOpdVisit: async (input) => commit((d) => startOpdVisit(d, userId(), input)),
    saveOpdVisit: async (visitId, input) => commit((d) => saveOpdVisit(d, userId(), visitId, input)),
    setOpdStatus: (visitId, status) => run((d, me) => setOpdStatus(d, me, visitId, status)),
    saveAdmission: async (input) => commit((d) => saveAdmission(d, userId(), input)),
    dischargeAdmission: (id) => run((d, me) => dischargeAdmission(d, me, id)),
    saveCharge: (input, id) => run((d, me) => saveCharge(d, me, input, id)),
    setChargeActive: (id, active) => run((d, me) => setChargeActive(d, me, id, active)),
    setFollowUp: (source, id, date) => run((d, me) => setFollowUp(d, me, source, id, date)),
    saveWard: (input, id) => run((d, me) => saveWard(d, me, input, id)),
    saveBed: (input, id) => run((d, me) => saveBed(d, me, input, id)),
    setBillDiscount: (billId, discount, reason) => run((d, me) => setBillDiscount(d, me, billId, discount, reason)),
    addBillItem: (billId, item) => run((d, me) => addBillItem(d, me, billId, item)),
    removeBillItem: (billId, itemId) => run((d, me) => removeBillItem(d, me, billId, itemId)),
    addPayment: async (input) => commit((d) => addPayment(d, input)),
    addRefund: async (input) => commit((d) => addRefund(d, userId(), input)),
    reversePayment: async (paymentId, note) => commit((d) => reversePayment(d, userId(), paymentId, note)),
    saveProduct: (input, id) => run((d, me) => saveProduct(d, me, input, id)),
    setProductActive: (id, active) => run((d, me) => setProductActive(d, me, id, active)),
    adjustStock: (input) => run((d, me) => adjustStock(d, me, input)),
    savePrescription: async (input, id) => commit((d) => savePrescription(d, userId(), input, id)),
    saveCertificate: async (input) => commit((d) => saveCertificate(d, userId(), input)),
    saveSettings: (patch, note) => run((d, me) => saveSettings(d, me, patch, note)),
    saveStaff: (input, id) => run((d, me) => saveStaff(d, me, input, id)),
    setStaffActive: (id, active) => run((d, me) => setStaffActive(d, me, id, active)),
    resetPassword: (id, password) => run((d, me) => resetPassword(d, me, id, password)),
    changeOwnPassword: (current, next) => run((d, me) => changeOwnPassword(d, me, current, next)),
  }
}
