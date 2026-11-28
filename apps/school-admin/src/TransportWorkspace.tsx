import React, { useState } from 'react';
type TransportStop = {
  id: string;
  name: string;
  sequence: number;
  allocated?: number;
};
type TransportVehicle = {
  id: string;
  registrationNumber: string;
  capacity: number;
  status: string;
  vehicleType?: string;
};
type TransportRoute = {
  id: string;
  name: string;
  startTime?: string;
  endTime?: string;
  status?: string;
  stops?: TransportStop[];
};
type TransportAllocation = {
  id: string;
  studentId: string;
  route?: TransportRoute;
  monthlyFee?: number;
  status: string;
};
type TransportTrip = {
  id: string;
  route?: TransportRoute;
  status: string;
  tripDate: string;
  direction?: string;
};
type TransportDocument = {
  id: string;
  documentNumber?: string;
  documentType?: string;
  expiresAt?: string;
  verificationStatus?: string;
};
type TransportPersonnel = {
  id: string;
  fullName: string;
  name?: string;
  personnelType?: string;
  phone?: string;
  licenseNumber?: string;
  licenseExpiry?: string;
  status?: string;
  verificationStatus?: string;
  documents?: TransportDocument[];
};
type TransportCapacitySummary = {
  routeId: string;
  routeName: string;
  allocated: number;
  overCapacity: boolean;
  remaining: number;
  stops: TransportStop[];
  vehicle?: TransportVehicle;
};
type TransportAttendanceSummary = { counts?: Record<string, number> };
type TransportGpsConsent = {
  personnelId: string;
  consentGranted: boolean;
};
type TransportIncident = {
  id: string;
  title: string;
  category?: string;
  severity?: string;
  status: string;
};
type TransportMaintenance = {
  id: string;
  vehicleId: string;
  description?: string;
  maintenanceType?: string;
  nextDueAt?: string;
  status: string;
};
type TransportExpiryReport = {
  documents?: TransportDocument[];
  maintenance?: TransportMaintenance[];
  personnel?: TransportPersonnel[];
  vehicles?: TransportVehicle[];
};
type TransportFeePlan = {
  id: string;
  name: string;
  code: string;
  amount: number;
  academicYear: string;
};
type TransportFeeInvoice = {
  id: string;
  invoiceNumber: string;
  studentId: string;
  billingPeriod: string;
  status: string;
  amountDue: number;
  payments?: unknown[];
  adjustments?: unknown[];
};
type TransportFeeLedger = {
  totals?: { invoiced?: number; paid?: number; due?: number };
  invoices?: TransportFeeInvoice[];
};
function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
export function TransportWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: {
  apiBase: string;
  organizationId: string;
  schoolId: string;
  token: string;
}) {
  const [vehicles, setVehicles] = useState<TransportVehicle[]>([]),
    [routes, setRoutes] = useState<TransportRoute[]>([]),
    [allocations, setAllocations] = useState<TransportAllocation[]>([]),
    [trips, setTrips] = useState<TransportTrip[]>([]),
    [reg, setReg] = useState(''),
    [capacity, setCapacity] = useState('40'),
    [routeName, setRouteName] = useState(''),
    [stopNames, setStopNames] = useState('Main Gate, Stop 1, Stop 2'),
    [studentId, setStudentId] = useState(''),
    [fee, setFee] = useState('0'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [personnel, setPersonnel] = useState<TransportPersonnel[]>([]),
    [personType, setPersonType] = useState('DRIVER'),
    [personName, setPersonName] = useState(''),
    [personPhone, setPersonPhone] = useState(''),
    [licenseNo, setLicenseNo] = useState(''),
    [licenseExpiry, setLicenseExpiry] = useState(''),
    [selectedVehicle, setSelectedVehicle] = useState(''),
    [selectedDriver, setSelectedDriver] = useState(''),
    [selectedAttendant, setSelectedAttendant] = useState(''),
    [linkedUser, setLinkedUser] = useState(''),
    [documentType, setDocumentType] = useState('LICENSE'),
    [documentNumber, setDocumentNumber] = useState(''),
    [documentExpiry, setDocumentExpiry] = useState(''),
    [documentOwner, setDocumentOwner] = useState(''),
    [capacitySummary, setCapacitySummary] = useState<TransportCapacitySummary[]>([]),
    [attendanceSummary, setAttendanceSummary] =
      useState<TransportAttendanceSummary | null>(null),
    [gpsConsents, setGpsConsents] = useState<TransportGpsConsent[]>([]),
    [gpsRetentionDays, setGpsRetentionDays] = useState('7'),
    [gpsProvider, setGpsProvider] = useState('GENERIC'),
    [incidentTitle, setIncidentTitle] = useState(''),
    [incidentSeverity, setIncidentSeverity] = useState('MEDIUM'),
    [incidentCategory, setIncidentCategory] = useState('BREAKDOWN'),
    [incidents, setIncidents] = useState<TransportIncident[]>([]),
    [maintenanceDesc, setMaintenanceDesc] = useState(''),
    [maintenanceDue, setMaintenanceDue] = useState(''),
    [maintenanceRows, setMaintenanceRows] = useState<TransportMaintenance[]>([]),
    [expiryReport, setExpiryReport] = useState<TransportExpiryReport | null>(null),
    [feePlanName, setFeePlanName] = useState('Monthly transport'),
    [feePlanCode, setFeePlanCode] = useState('TR-MONTHLY'),
    [feePlanAmount, setFeePlanAmount] = useState('1500'),
    [feeAcademicYear, setFeeAcademicYear] = useState('2026-27'),
    [feePeriod, setFeePeriod] = useState('2026-11'),
    [feePlans, setFeePlans] = useState<TransportFeePlan[]>([]),
    [feeLedger, setFeeLedger] = useState<TransportFeeLedger | null>(null),
    [feeInvoiceId, setFeeInvoiceId] = useState(''),
    [feePaymentAmount, setFeePaymentAmount] = useState(''),
    [feePaymentRef, setFeePaymentRef] = useState('');
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/transport`;
  async function req(path: string, init: RequestInit = {}) {
    const r = await fetch(base + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(x.error || `Request failed ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const [v, r, a, t, p, c, att] = await Promise.all([
        req('/vehicles'),
        req('/routes'),
        req('/allocations'),
        req('/trips'),
        req('/personnel'),
        req('/capacity-summary'),
        req('/attendance-summary'),
      ]);
      setVehicles(v || []);
      setRoutes(r || []);
      setAllocations(a || []);
      setTrips(t || []);
      setPersonnel(p || []);
      setCapacitySummary(c || []);
      setAttendanceSummary(att || null);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
      void loadP564();
      void loadTransportFees();
    }
  }
  async function loadTransportFees() {
    try {
      const [p, l] = await Promise.all([
        req('/fees/plans'),
        req('/fees/ledger'),
      ]);
      setFeePlans(p || []);
      setFeeLedger(l || null);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createTransportFeePlan() {
    try {
      await req('/fees/plans', {
        method: 'POST',
        body: JSON.stringify({
          name: feePlanName,
          code: feePlanCode,
          amount: Number(feePlanAmount),
          academicYear: feeAcademicYear,
          billingCycle: 'MONTHLY',
        }),
      });
      await loadTransportFees();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function generateTransportInvoices() {
    try {
      const r = await req('/fees/invoices/generate', {
        method: 'POST',
        body: JSON.stringify({
          billingPeriod: feePeriod,
          academicYear: feeAcademicYear,
          description: `Transport fee ${feePeriod}`,
        }),
      });
      setError(`Transport invoices created: ${r.created}`);
      await loadTransportFees();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function recordTransportPayment() {
    try {
      await req(`/fees/invoices/${feeInvoiceId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(feePaymentAmount),
          method: 'UPI',
          reference: feePaymentRef,
        }),
      });
      setFeePaymentAmount('');
      setFeePaymentRef('');
      await loadTransportFees();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function loadP564() {
    try {
      const [i, m] = await Promise.all([
        req('/incidents'),
        req('/maintenance'),
      ]);
      setIncidents(i || []);
      setMaintenanceRows(m || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createIncident() {
    if (!incidentTitle.trim()) return;
    try {
      await req('/incidents', {
        method: 'POST',
        body: JSON.stringify({
          category: incidentCategory,
          severity: incidentSeverity,
          title: incidentTitle,
          emergencyContacted: false,
        }),
      });
      setIncidentTitle('');
      await loadP564();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createMaintenance() {
    const v = vehicles[0];
    if (!v || !maintenanceDesc.trim()) return;
    try {
      await req('/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: v.id,
          maintenanceType: 'SERVICE',
          description: maintenanceDesc,
          nextDueAt: maintenanceDue
            ? new Date(maintenanceDue).toISOString()
            : undefined,
        }),
      });
      setMaintenanceDesc('');
      setMaintenanceDue('');
      await loadP564();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function loadGpsConsent() {
    try {
      const c = await req('/gps/consent');
      setGpsConsents(c || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function setGpsConsent(personnelId: string, consentGranted: boolean) {
    try {
      await req(`/gps/consent/${personnelId}`, {
        method: 'POST',
        body: JSON.stringify({ consentGranted, consentVersion: '1' }),
      });
      await loadGpsConsent();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addVehicle() {
    if (!reg.trim()) return;
    try {
      await req('/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: reg,
          capacity: Number(capacity),
        }),
      });
      setReg('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addRoute() {
    if (!routeName.trim()) return;
    const stops = stopNames
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((entry, i) => {
        const [name, lat, lon] = entry.split('|').map((x) => x.trim());
        return {
          name,
          sequence: i + 1,
          latitude: lat !== undefined && lat !== '' ? Number(lat) : undefined,
          longitude: lon !== undefined && lon !== '' ? Number(lon) : undefined,
        };
      });
    try {
      await req('/routes', {
        method: 'POST',
        body: JSON.stringify({
          name: routeName,
          startTime: '07:00',
          endTime: '17:00',
          stops,
          vehicleId: selectedVehicle || undefined,
          driverId: selectedDriver || undefined,
          attendantId: selectedAttendant || undefined,
        }),
      });
      setRouteName('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addPersonnel() {
    if (!personName.trim()) return;
    try {
      await req('/personnel', {
        method: 'POST',
        body: JSON.stringify({
          personnelType: personType,
          fullName: personName,
          staffUserId: linkedUser || undefined,
          phone: personPhone || undefined,
          licenseNumber: licenseNo || undefined,
          licenseExpiry: licenseExpiry
            ? new Date(licenseExpiry).toISOString()
            : undefined,
        }),
      });
      setPersonName('');
      setLinkedUser('');
      setPersonPhone('');
      setLicenseNo('');
      setLicenseExpiry('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function verifyPersonnel(id: string, verificationStatus: string) {
    try {
      await req(`/personnel/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verificationStatus }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function allocate() {
    const r = routes[0],
      s = r?.stops?.[0];
    if (!studentId || !r || !s) return;
    try {
      await req('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          routeId: r.id,
          stopId: s.id,
          academicYear: '2026-27',
          monthlyFee: Number(fee),
        }),
      });
      setStudentId('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  return (
    <section style={{ display: 'grid', gap: 12, maxWidth: 1100 }}>
      <h2>Transport Management</h2>
      <button
        disabled={busy}
        onClick={async () => {
          try {
            setAttendanceSummary(await req('/attendance-summary'));
          } catch (e: unknown) {
            setError(getErrorMessage(e));
          }
        }}
      >
        Refresh pickup/drop attendance summary
      </button>
      {attendanceSummary ? (
        <aside>
          <strong>Daily pickup/drop attendance</strong>
          <div>
            {Object.entries(attendanceSummary.counts || {}).map(
              ([status, count]) => (
                <span key={status} style={{ marginRight: 10 }}>
                  {status}: {count}
                </span>
              ),
            )}
          </div>
        </aside>
      ) : null}
      <p>
        Vehicles, route stops, student allocation and trip operations. Records
        are scoped to the active school.
      </p>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={load}>
        Refresh data
      </button>
      <fieldset>
        <legend>Register vehicle</legend>
        <input
          placeholder="Registration number"
          value={reg}
          onChange={(e) => setReg(e.target.value)}
        />
        <input
          type="number"
          min="1"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          placeholder="Capacity"
        />
        <button disabled={busy || !reg.trim()} onClick={addVehicle}>
          Add vehicle
        </button>
      </fieldset>
      <fieldset>
        <legend>Create route and stops</legend>
        <input
          placeholder="Route name"
          value={routeName}
          onChange={(e) => setRouteName(e.target.value)}
        />
        <input
          style={{ width: 'min(100%,520px)' }}
          placeholder="Stops: Main Gate or Stop 1|12.9716|77.5946 (name|latitude|longitude)"
          value={stopNames}
          onChange={(e) => setStopNames(e.target.value)}
        />
        <select
          aria-label="Assigned vehicle"
          value={selectedVehicle}
          onChange={(e) => setSelectedVehicle(e.target.value)}
        >
          <option value="">No vehicle assigned</option>
          {vehicles
            .filter((v) => v.status === 'ACTIVE')
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.registrationNumber}
              </option>
            ))}
        </select>
        <select
          aria-label="Assigned verified driver"
          value={selectedDriver}
          onChange={(e) => setSelectedDriver(e.target.value)}
        >
          <option value="">No driver assigned</option>
          {personnel
            .filter(
              (p) =>
                p.personnelType === 'DRIVER' &&
                p.status === 'ACTIVE' &&
                p.verificationStatus === 'VERIFIED',
            )
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
        </select>
        <select
          aria-label="Assigned verified attendant"
          value={selectedAttendant}
          onChange={(e) => setSelectedAttendant(e.target.value)}
        >
          <option value="">No attendant assigned</option>
          {personnel
            .filter(
              (p) =>
                p.personnelType === 'ATTENDANT' &&
                p.status === 'ACTIVE' &&
                p.verificationStatus === 'VERIFIED',
            )
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
        </select>
        <button disabled={busy || !routeName.trim()} onClick={addRoute}>
          Create route
        </button>
      </fieldset>
      <fieldset>
        <legend>Student transport allocation</legend>
        <input
          placeholder="Student ID"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
        />
        <input
          type="number"
          min="0"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          placeholder="Monthly fee"
        />
        <button
          disabled={busy || !studentId || !routes.length}
          onClick={allocate}
        >
          Allocate to first route / stop
        </button>
      </fieldset>
      <h3>Vehicles ({vehicles.length})</h3>
      {vehicles.map((v) => (
        <article key={v.id}>
          {v.registrationNumber} · {v.vehicleType} · seats {v.capacity} ·{' '}
          {v.status}
        </article>
      ))}
      <h3>Routes ({routes.length})</h3>
      {routes.map((r) => (
        <article key={r.id}>
          <strong>{r.name}</strong> · {r.startTime}-{r.endTime}
          <ol>
            {r.stops?.map((s) => (
              <li key={s.id}>
                {s.sequence}. {s.name}
              </li>
            ))}
          </ol>
        </article>
      ))}
      <h3>Route capacity</h3>
      {capacitySummary.map((c) => (
        <article key={c.routeId}>
          <strong>{c.routeName}</strong> · Vehicle{' '}
          {c.vehicle?.registrationNumber || 'Unassigned'} · Seats{' '}
          {c.vehicle?.capacity ?? '—'} · Allocated {c.allocated} · Remaining{' '}
          {c.remaining ?? '—'}{' '}
          {c.overCapacity && <span role="alert">OVER CAPACITY</span>}
          <ul>
            {c.stops.map((st) => (
              <li key={st.id}>
                {st.sequence}. {st.name}: {st.allocated} allocated
              </li>
            ))}
          </ul>
        </article>
      ))}
      <h3>Allocations ({allocations.length})</h3>
      {allocations.map((a) => (
        <article key={a.id}>
          Student {a.studentId} · {a.route?.name} · ₹{a.monthlyFee}/month ·{' '}
          {a.status}
        </article>
      ))}
      <h3>Trips ({trips.length})</h3>
      {trips.map((t) => (
        <article key={t.id}>
          {t.route?.name} · {new Date(t.tripDate).toLocaleString()} ·{' '}
          {t.direction} · {t.status}
        </article>
      ))}
      <fieldset>
        <legend>Driver / attendant onboarding</legend>
        <select
          value={personType}
          onChange={(e) => setPersonType(e.target.value)}
        >
          <option value="DRIVER">Driver</option>
          <option value="ATTENDANT">Attendant</option>
        </select>
        <input
          placeholder="Full name"
          value={personName}
          onChange={(e) => setPersonName(e.target.value)}
        />
        <input
          placeholder="Linked user account ID (driver login)"
          value={linkedUser}
          onChange={(e) => setLinkedUser(e.target.value)}
        />
        <input
          placeholder="Phone"
          value={personPhone}
          onChange={(e) => setPersonPhone(e.target.value)}
        />
        <input
          placeholder="License number (driver)"
          value={licenseNo}
          onChange={(e) => setLicenseNo(e.target.value)}
        />
        <input
          type="date"
          value={licenseExpiry}
          onChange={(e) => setLicenseExpiry(e.target.value)}
          aria-label="License expiry"
        />
        <button disabled={busy || !personName.trim()} onClick={addPersonnel}>
          Add personnel
        </button>
      </fieldset>
      <h3>Personnel & verification ({personnel.length})</h3>
      {personnel.map((p) => (
        <article key={p.id}>
          <strong>{p.fullName}</strong> · {p.personnelType} ·{' '}
          {p.phone || 'No phone'} · {p.licenseNumber || 'No license'}
          {p.licenseExpiry
            ? ` · Expires ${new Date(p.licenseExpiry).toLocaleDateString()}`
            : ''}{' '}
          · {p.status} · {p.verificationStatus}
          {p.verificationStatus !== 'VERIFIED' && (
            <>
              <button onClick={() => verifyPersonnel(p.id, 'VERIFIED')}>
                Verify
              </button>
              <button onClick={() => verifyPersonnel(p.id, 'REJECTED')}>
                Reject
              </button>
            </>
          )}
        </article>
      ))}
      <fieldset>
        <legend>Personnel documents</legend>
        <select
          aria-label="Document owner"
          value={documentOwner}
          onChange={(e) => setDocumentOwner(e.target.value)}
        >
          <option value="">Select personnel</option>
          {personnel.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </select>
        <select
          aria-label="Document type"
          value={documentType}
          onChange={(e) => setDocumentType(e.target.value)}
        >
          <option value="LICENSE">License</option>
          <option value="IDENTITY">Identity</option>
          <option value="MEDICAL">Medical</option>
          <option value="POLICE_VERIFICATION">Police verification</option>
          <option value="OTHER">Other</option>
        </select>
        <input
          placeholder="Document number"
          value={documentNumber}
          onChange={(e) => setDocumentNumber(e.target.value)}
        />
        <input
          type="date"
          aria-label="Document expiry date"
          value={documentExpiry}
          onChange={(e) => setDocumentExpiry(e.target.value)}
        />
        <button
          disabled={!documentOwner || busy}
          onClick={async () => {
            try {
              await req(`/personnel/${documentOwner}/documents`, {
                method: 'POST',
                body: JSON.stringify({
                  documentType,
                  documentNumber: documentNumber || undefined,
                  expiresAt: documentExpiry
                    ? new Date(documentExpiry).toISOString()
                    : undefined,
                }),
              });
              setDocumentNumber('');
              setDocumentExpiry('');
              await load();
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Add document record
        </button>
      </fieldset>
      {personnel.flatMap((p) =>
        (p.documents || []).map((d) => (
          <article key={d.id}>
            <strong>{p.fullName}</strong> · {d.documentType} ·{' '}
            {d.documentNumber || 'No number'}
            {d.expiresAt
              ? ` · Expires ${new Date(d.expiresAt).toLocaleDateString()}`
              : ''}{' '}
            · {d.verificationStatus}
            {d.verificationStatus !== 'VERIFIED' && (
              <button
                onClick={async () => {
                  try {
                    await req(`/personnel/${p.id}/documents/${d.id}/verify`, {
                      method: 'POST',
                      body: JSON.stringify({ verificationStatus: 'VERIFIED' }),
                    });
                    await load();
                  } catch (e: unknown) {
                    setError(getErrorMessage(e));
                  }
                }}
              >
                Verify document
              </button>
            )}
          </article>
        )),
      )}
      <button
        onClick={async () => {
          try {
            const x = await req('/personnel/expiry-report?daysAhead=30');
            setError(
              `Expiry watch: ${x.licenses?.length || 0} licenses, ${x.documents?.length || 0} documents within 30 days`,
            );
          } catch (e: unknown) {
            setError(getErrorMessage(e));
          }
        }}
      >
        Check 30-day expiry report
      </button>
      <fieldset>
        <legend>P564 incidents & emergency response</legend>
        <input
          aria-label="Incident title"
          placeholder="Incident title"
          value={incidentTitle}
          onChange={(e) => setIncidentTitle(e.target.value)}
        />
        <select
          aria-label="Incident category"
          value={incidentCategory}
          onChange={(e) => setIncidentCategory(e.target.value)}
        >
          <option value="ACCIDENT">Accident</option>
          <option value="BREAKDOWN">Breakdown</option>
          <option value="SAFETY">Safety</option>
          <option value="MEDICAL">Medical</option>
          <option value="BEHAVIOUR">Behaviour</option>
          <option value="OTHER">Other</option>
        </select>
        <select
          aria-label="Incident severity"
          value={incidentSeverity}
          onChange={(e) => setIncidentSeverity(e.target.value)}
        >
          <option>LOW</option>
          <option>MEDIUM</option>
          <option>HIGH</option>
          <option>CRITICAL</option>
        </select>
        <button disabled={!incidentTitle.trim()} onClick={createIncident}>
          Report incident
        </button>
        <button onClick={() => void loadP564()}>
          Refresh incidents and maintenance
        </button>
        {incidents.map((i) => (
          <article key={i.id}>
            <strong>{i.title}</strong> · {i.category} · {i.severity} ·{' '}
            {i.status}
            <button
              onClick={async () => {
                try {
                  await req(`/incidents/${i.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'ACKNOWLEDGED' }),
                  });
                  await loadP564();
                } catch (e: unknown) {
                  setError(getErrorMessage(e));
                }
              }}
            >
              Acknowledge
            </button>
            <button
              onClick={async () => {
                try {
                  await req(`/incidents/${i.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      status: 'RESOLVED',
                      resolutionNotes: 'Resolved by transport admin',
                    }),
                  });
                  await loadP564();
                } catch (e: unknown) {
                  setError(getErrorMessage(e));
                }
              }}
            >
              Resolve
            </button>
          </article>
        ))}
      </fieldset>
      <fieldset>
        <legend>P564 vehicle maintenance & inspections</legend>
        <input
          placeholder="Maintenance description"
          value={maintenanceDesc}
          onChange={(e) => setMaintenanceDesc(e.target.value)}
        />
        <input
          type="date"
          aria-label="Next maintenance due"
          value={maintenanceDue}
          onChange={(e) => setMaintenanceDue(e.target.value)}
        />
        <button
          disabled={!vehicles.length || !maintenanceDesc.trim()}
          onClick={createMaintenance}
        >
          Schedule service for first vehicle
        </button>
        {maintenanceRows.map((m) => (
          <article key={m.id}>
            Vehicle {m.vehicleId} · {m.maintenanceType} · {m.description} ·{' '}
            {m.status}
            {m.nextDueAt
              ? ` · Due ${new Date(m.nextDueAt).toLocaleDateString()}`
              : ''}
            <button
              onClick={async () => {
                try {
                  await req(`/maintenance/${m.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'COMPLETED' }),
                  });
                  await loadP564();
                } catch (e: unknown) {
                  setError(getErrorMessage(e));
                }
              }}
            >
              Mark completed
            </button>
          </article>
        ))}
      </fieldset>
      <fieldset>
        <legend>P564 compliance expiry dashboard</legend>
        <button
          onClick={async () => {
            try {
              setExpiryReport(
                await req('/compliance/expiry-report?daysAhead=60'),
              );
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Refresh 60-day expiry report
        </button>
        {expiryReport && (
          <p>
            Vehicle expiries: {expiryReport.vehicles?.length || 0} · Personnel
            licenses: {expiryReport.personnel?.length || 0} · Documents:{' '}
            {expiryReport.documents?.length || 0} · Maintenance due:{' '}
            {expiryReport.maintenance?.length || 0}
          </p>
        )}
      </fieldset>
      <fieldset>
        <legend>P562 GPS privacy controls</legend>
        <p>
          GPS disabled by default. Retention bounded to 1–30 days. Consent must
          be granted before any driver location is accepted.
        </p>
        <input
          aria-label="GPS retention days"
          type="number"
          min="1"
          max="30"
          value={gpsRetentionDays}
          onChange={(e) => setGpsRetentionDays(e.target.value)}
        />
        <select
          aria-label="GPS provider"
          value={gpsProvider}
          onChange={(e) => setGpsProvider(e.target.value)}
        >
          <option value="GENERIC">GENERIC</option>
          <option value="MANUAL">MANUAL</option>
          <option value="FUTURE_VENDOR_ADAPTER">Future vendor adapter</option>
        </select>
        <button
          disabled={busy}
          onClick={async () => {
            try {
              const g = await req('/gps/config');
              setError(
                `GPS config: ${g.enabled ? 'ENABLED' : 'DISABLED'} · provider ${g.provider} · retention ${g.retentionDays} days`,
              );
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Read GPS configuration
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            try {
              await req('/gps/config', {
                method: 'PUT',
                body: JSON.stringify({
                  enabled: true,
                  provider: gpsProvider,
                  retentionDays: Math.max(
                    1,
                    Math.min(30, Number(gpsRetentionDays) || 7),
                  ),
                  updateIntervalSeconds: 60,
                }),
              });
              setError('GPS enabled · GENERIC provider · 7-day retention');
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Enable GPS with selected provider/retention
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            try {
              await req('/gps/config', {
                method: 'PUT',
                body: JSON.stringify({
                  enabled: false,
                  provider: gpsProvider,
                  retentionDays: Math.max(
                    1,
                    Math.min(30, Number(gpsRetentionDays) || 7),
                  ),
                  updateIntervalSeconds: 60,
                }),
              });
              setError('GPS disabled');
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Disable GPS
        </button>
        <button disabled={busy} onClick={() => void loadGpsConsent()}>
          Refresh personnel consent list
        </button>
        {personnel.map((p) => {
          const c = gpsConsents.find((x) => x.personnelId === p.id);
          return (
            <article key={p.id}>
              <strong>{p.fullName}</strong> ·{' '}
              {c?.consentGranted ? 'CONSENT GRANTED' : 'NO CONSENT'}{' '}
              <button onClick={() => void setGpsConsent(p.id, true)}>
                Grant
              </button>
              <button onClick={() => void setGpsConsent(p.id, false)}>
                Revoke
              </button>
            </article>
          );
        })}
      </fieldset>
      <fieldset>
        <legend>P565 transport fees · plans, invoices and ledger</legend>
        <input
          aria-label="Fee plan name"
          value={feePlanName}
          onChange={(e) => setFeePlanName(e.target.value)}
          placeholder="Plan name"
        />
        <input
          aria-label="Fee plan code"
          value={feePlanCode}
          onChange={(e) => setFeePlanCode(e.target.value)}
          placeholder="Plan code"
        />
        <input
          aria-label="Fee plan amount"
          type="number"
          min="1"
          value={feePlanAmount}
          onChange={(e) => setFeePlanAmount(e.target.value)}
        />
        <input
          aria-label="Fee academic year"
          value={feeAcademicYear}
          onChange={(e) => setFeeAcademicYear(e.target.value)}
        />
        <button onClick={createTransportFeePlan}>
          Create transport fee plan
        </button>
        <input
          aria-label="Billing period"
          type="month"
          value={feePeriod}
          onChange={(e) => setFeePeriod(e.target.value)}
        />
        <button onClick={generateTransportInvoices}>
          Generate monthly invoices for active allocations
        </button>
        <button onClick={loadTransportFees}>
          Refresh transport fee ledger
        </button>
        <h4>Fee plans ({feePlans.length})</h4>
        {feePlans.map((p) => (
          <article key={p.id}>
            {p.name} · {p.code} · ₹{p.amount} · {p.academicYear}
          </article>
        ))}
        <h4>Ledger totals</h4>
        {feeLedger && (
          <p>
            Invoiced ₹{feeLedger.totals?.invoiced || 0} · Paid ₹
            {feeLedger.totals?.paid || 0} · Outstanding ₹
            {feeLedger.totals?.due || 0}
          </p>
        )}
        {(feeLedger?.invoices || []).map((i) => (
          <article key={i.id}>
            <strong>{i.invoiceNumber}</strong> · Student {i.studentId} ·{' '}
            {i.billingPeriod} · {i.status} · Due ₹{i.amountDue} · Payments{' '}
            {(i.payments || []).length} · Adjustments{' '}
            {(i.adjustments || []).length}
            <button onClick={() => setFeeInvoiceId(i.id)}>
              Select for payment
            </button>
            <button
              onClick={async () => {
                const amount = Number(
                  window.prompt('Waiver amount (INR)', '0') || '0',
                );
                const reason = window.prompt('Reason for waiver');
                if (!reason || !Number.isFinite(amount) || amount < 0) return;
                try {
                  await req(`/fees/invoices/${i.id}/adjust`, {
                    method: 'POST',
                    body: JSON.stringify({
                      discountAmount: 0,
                      waiverAmount: amount,
                      reason,
                    }),
                  });
                  await loadTransportFees();
                } catch (e: unknown) {
                  setError(getErrorMessage(e));
                }
              }}
            >
              Add audited adjustment note
            </button>
          </article>
        ))}
        <input
          aria-label="Payment amount"
          type="number"
          min="0.01"
          value={feePaymentAmount}
          onChange={(e) => setFeePaymentAmount(e.target.value)}
          placeholder="Payment amount"
        />
        <input
          aria-label="Payment reference"
          value={feePaymentRef}
          onChange={(e) => setFeePaymentRef(e.target.value)}
          placeholder="Unique payment reference"
        />
        <button
          disabled={!feeInvoiceId || !feePaymentAmount || !feePaymentRef}
          onClick={recordTransportPayment}
        >
          Record payment
        </button>
      </fieldset>
    </section>
  );
}
