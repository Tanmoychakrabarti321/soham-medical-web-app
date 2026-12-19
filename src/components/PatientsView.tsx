import { useMemo, useState } from 'react';
import { FileText, Pencil, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import {
  AGE_GROUP_LABELS,
  computeAgeGroup,
  formatAgeDisplay,
  PGICH_WARDS,
} from '../lib/hematologyEngine';
import {
  createPatientRecord,
  deletePatientRecord,
  generateUhid,
  updatePatientRecord,
} from '../lib/lisService';
import { formatDateTime, ORDER_STATUS_META } from '../lib/tatEngine';
import {
  hasFullAccessRole,
  type AgeUnit,
  type LabOrder,
  type Patient,
  type PatientSex,
  type StaffProfile,
} from '../types/lis';

interface PatientsViewProps {
  patients: Patient[];
  orders: LabOrder[];
  staffProfile: StaffProfile;
  loading: boolean;
  onStartOrderForPatient: (patient: Patient) => void;
  onOpenReport: (order: LabOrder) => void;
  onOpenWorkbench: (order: LabOrder) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

interface PatientFormState {
  uhid: string;
  fullName: string;
  ageValue: string;
  ageUnit: AgeUnit;
  sex: PatientSex;
  ward: string;
  referringDoctor: string;
  contactPhone: string;
}

const emptyForm = (): PatientFormState => ({
  uhid: generateUhid(),
  fullName: '',
  ageValue: '5',
  ageUnit: 'years',
  sex: 'Male',
  ward: PGICH_WARDS[0],
  referringDoctor: 'Dr. ',
  contactPhone: '',
});

export function PatientsView({
  patients,
  orders,
  staffProfile,
  loading,
  onStartOrderForPatient,
  onOpenReport,
  onOpenWorkbench,
  onToast,
}: PatientsViewProps) {
  const [search, setSearch] = useState('');
  const [wardFilter, setWardFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState<PatientFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [historyPatient, setHistoryPatient] = useState<Patient | null>(null);

  const ordersByPatient = useMemo(() => {
    const map = new Map<string, LabOrder[]>();
    for (const o of orders) {
      const list = map.get(o.patientId) ?? [];
      list.push(o);
      map.set(o.patientId, list);
    }
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (wardFilter !== 'ALL' && p.ward !== wardFilter) return false;
      if (!q) return true;
      return (
        p.uhid.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.ward.toLowerCase().includes(q) ||
        p.referringDoctor.toLowerCase().includes(q)
      );
    });
  }, [patients, search, wardFilter]);

  const computedBracket = useMemo(() => {
    const num = Number(form.ageValue);
    return computeAgeGroup(Number.isFinite(num) ? num : 0, form.ageUnit, form.sex);
  }, [form.ageValue, form.ageUnit, form.sex]);

  const openCreateModal = () => {
    setEditingPatient(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEditModal = (patient: Patient) => {
    setEditingPatient(patient);
    setForm({
      uhid: patient.uhid,
      fullName: patient.fullName,
      ageValue: String(patient.ageValue),
      ageUnit: patient.ageUnit,
      sex: patient.sex,
      ward: patient.ward,
      referringDoctor: patient.referringDoctor,
      contactPhone: patient.contactPhone,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.uhid.trim()) {
      onToast('Patient name and UHID are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        uhid: form.uhid.trim(),
        fullName: form.fullName.trim(),
        ageValue: Number(form.ageValue) || 0,
        ageUnit: form.ageUnit,
        sex: form.sex,
        ward: form.ward,
        referringDoctor: form.referringDoctor.trim() || 'Duty Medical Officer',
        contactPhone: form.contactPhone.trim(),
      };
      if (editingPatient) {
        await updatePatientRecord(editingPatient.id, payload);
        onToast(`Updated patient ${payload.fullName} (${payload.uhid}).`, 'success');
      } else {
        await createPatientRecord(staffProfile, payload);
        onToast(`Registered patient ${payload.fullName} (${payload.uhid}).`, 'success');
      }
      setModalOpen(false);
    } catch {
      onToast('Unable to save patient record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (patient: Patient) => {
    if (!hasFullAccessRole(staffProfile.role)) return;
    try {
      await deletePatientRecord(patient.id);
      onToast(`Removed patient ${patient.fullName}.`, 'info');
      if (historyPatient?.id === patient.id) setHistoryPatient(null);
    } catch {
      onToast('Could not delete patient record.', 'error');
    }
  };

  const historyOrders = historyPatient ? (ordersByPatient.get(historyPatient.id) ?? []) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Patient Registry
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {patients.length} registered patients · Automatic pediatric &amp; adult reference range classification
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Register Patient</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by UHID, patient name, ward, or referring physician..."
            className="rounded-xl w-full border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={wardFilter}
          onChange={(e) => setWardFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-teal-600 focus:outline-none"
        >
          <option value="ALL">All PGICH Wards / Units</option>
          {PGICH_WARDS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </div>

      {/* Patient Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-9 bg-slate-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No matching patients found</p>
            <p className="mt-1 text-xs text-slate-500">
              Register a new PGICH patient or adjust your ward and search filters.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-xl mt-4 bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              Register First Patient
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 pl-5 pr-3">UHID</th>
                <th className="py-2.5 px-3">Patient Name</th>
                <th className="py-2.5 px-3">Age / Sex &amp; Ref Bracket</th>
                <th className="py-2.5 px-3">Ward / Unit</th>
                <th className="py-2.5 px-3">Referring Clinician</th>
                <th className="py-2.5 px-3 text-right">Orders</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filtered.map((patient) => {
                const patOrders = ordersByPatient.get(patient.id) ?? [];
                return (
                  <tr key={patient.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pl-5 pr-3 font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {patient.uhid}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{patient.fullName}</div>
                      {patient.contactPhone && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {patient.contactPhone}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono text-slate-900 tabular-nums">
                        {formatAgeDisplay(patient.ageValue, patient.ageUnit)} / {patient.sex}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {AGE_GROUP_LABELS[patient.ageGroup]}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700">{patient.ward}</td>
                    <td className="py-3 px-3 text-slate-600">{patient.referringDoctor}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      <button
                        type="button"
                        onClick={() => setHistoryPatient(patient)}
                        className="text-teal-700 hover:underline cursor-pointer"
                      >
                        {patOrders.length} {patOrders.length === 1 ? 'order' : 'orders'}
                      </button>
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onStartOrderForPatient(patient)}
                          className="inline-flex items-center gap-1 border border-teal-200 bg-teal-50/60 px-2.5 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-100/70 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Order</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(patient)}
                          title="Edit Patient"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {hasFullAccessRole(staffProfile.role) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(patient)}
                            title="Delete Patient"
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Patient Registration / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="rounded-2xl w-full max-w-xl border border-slate-200 bg-white">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingPatient ? 'Update Patient Demographics' : 'Register New PGICH Patient'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Hospital UHID *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.uhid}
                    onChange={(e) => setForm({ ...form, uhid: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Patient Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="e.g., Baby of Kavita / Aarav Sharma"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Age *</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={form.ageValue}
                    onChange={(e) => setForm({ ...form, ageValue: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Unit</label>
                  <select
                    value={form.ageUnit}
                    onChange={(e) => setForm({ ...form, ageUnit: e.target.value as AgeUnit })}
                    className="rounded-2xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="days">Days (Neonate)</option>
                    <option value="months">Months (Infant)</option>
                    <option value="years">Years</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Sex</label>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value as PatientSex })}
                    className="rounded-2xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs text-slate-600">
                Reference Interval Bracket:{' '}
                <span className="font-semibold text-slate-900">
                  {AGE_GROUP_LABELS[computedBracket]}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Ward / Clinical Unit
                  </label>
                  <select
                    value={form.ward}
                    onChange={(e) => setForm({ ...form, ward: e.target.value })}
                    className="rounded-2xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {PGICH_WARDS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Referring Clinician *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.referringDoctor}
                    onChange={(e) => setForm({ ...form, referringDoctor: e.target.value })}
                    placeholder="Dr. Nita Radhakrishnan"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Attendant Contact Phone (Optional)
                </label>
                <input
                  type="text"
                  value={form.contactPhone}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  placeholder="+91 98XXXXXXXX"
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Patient History Drawer */}
      {historyPatient && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="w-full max-w-lg bg-white border-l border-slate-200 h-full flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {historyPatient.fullName}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  <span className="font-mono">{historyPatient.uhid}</span>
                  {' · '}
                  {formatAgeDisplay(historyPatient.ageValue, historyPatient.ageUnit)}/{historyPatient.sex}
                  {' · '}
                  {historyPatient.ward}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPatient(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {historyOrders.length === 0 ? (
                <p className="text-xs text-slate-500">No lab orders recorded for this patient yet.</p>
              ) : (
                historyOrders.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  return (
                    <div
                      key={order.id}
                      className="border border-slate-200 p-4 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {order.accessionId}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {order.requestedPanels.map((p) => p.toUpperCase()).join(' / ')}
                          {' · '}
                          <span className={meta.textClass}>
                            {meta.glyph} {meta.label}
                          </span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          Ordered {formatDateTime(order.orderedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {order.status === 'verified' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryPatient(null);
                              onOpenReport(order);
                            }}
                            className="inline-flex items-center gap-1 border border-slate-200 px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Report</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryPatient(null);
                              onOpenWorkbench(order);
                            }}
                            className="border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Workbench
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const p = historyPatient;
                  setHistoryPatient(null);
                  onStartOrderForPatient(p);
                }}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
              >
                Create New Order for Patient
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
