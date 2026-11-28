import React, { useEffect, useState } from 'react';
type HostelBed = {
  id: string;
  bedNumber: string;
  status: string;
  room?: { roomNumber?: string; building?: { name?: string } };
  roomNumber?: string;
  buildingName?: string;
};
type HostelRoom = {
  id: string;
  roomNumber: string;
  status?: string;
  beds?: HostelBed[];
};
type HostelBuilding = {
  id: string;
  name: string;
  hostelType?: string;
  status?: string;
  rooms?: HostelRoom[];
};
type HostelAllocation = {
  id: string;
  studentId: string;
  bedId?: string;
  bed?: HostelBed;
  academicYear?: string;
  monthlyFee?: number;
  status: string;
};
type HostelIncident = {
  id: string;
  description: string;
  incidentType: string;
  occurredAt: string;
  severity?: string;
  status?: string;
};
type HostelAttendanceRecord = {
  id: string;
  allocationId: string;
  studentId?: string;
  status: string;
  absenceVerifiedAt?: string | null;
  note?: string;
};
type HostelAttendanceSession = {
  id: string;
  sessionDate: string;
  sessionType: string;
  status: string;
  records?: HostelAttendanceRecord[];
};
type HostelAttendanceRoundEntry = {
  id: string;
  allocationId: string;
  studentId?: string;
  result?: string;
};
type HostelAttendanceRound = {
  id: string;
  scheduledAt: string;
  status: string;
  entries?: HostelAttendanceRoundEntry[];
};
type HostelVisitor = {
  id: string;
  contactNumber?: string;
  destination?: string;
  expectedReturn?: string;
  reason?: string;
  requestedDeparture?: string;
  actualReturnAt?: string | null;
  status: string;
  decisionNote?: string | null;
  gatePass?: {
    passCode?: string;
    status?: string;
    validUntil: string;
  } | null;
  visitorName: string;
  visitorPhone?: string;
  identityType?: string;
  identityLast4?: string;
  allocationId?: string;
  purpose?: string;
};
type HostelPass = {
  id: string;
  passCode?: string;
  passType?: string;
  purpose?: string;
  status: string;
  validFrom: string;
  validUntil: string;
  allocationId?: string;
};
type HostelLeave = {
  id: string;
  studentId: string;
  status: string;
  requestedDeparture: string;
  expectedReturn: string;
  reason: string;
  destination?: string;
  contactNumber?: string;
  decisionNote?: string;
  gatePass?: { passCode?: string; status?: string };
  actualReturnAt?: string | null;
};
type HostelLeaveEvent = {
  id: string;
  channel?: string;
  delivery?: { status?: string; attempts?: number };
  eventType?: string;
  lastError?: string | null;
  status?: string;
};
type HostelWaitlistEntry = {
  id: string;
  studentId: string;
  academicYear: string;
  priority?: number;
  status: string;
  offerExpiresAt?: string | null;
  eligibilityStatus?: string;
};
type HostelCapacity = {
  totalBeds?: number;
  occupiedBeds?: number;
  availableBeds?: number;
  [key: string]: number | undefined;
};
type HostelCurfewPolicy = {
  id: string;
  name: string;
  curfewTime?: string;
  graceMinutes?: number;
  isActive?: boolean;
};
type HostelCurfewEvent = {
  id: string;
  allocationId?: string;
  eventType?: string;
  status?: string;
  occurredAt: string;
  minutesLate?: number;
};
type HostelEscalation = {
  id: string;
  allocationId?: string;
  severity?: string;
  status: string;
  summary?: string;
  createdAt: string;
  resolution?: string | null;
};
type HostelMaintenanceTicket = {
  id: string;
  title: string;
  priority?: string;
  status: string;
  closureEvidence?: string | null;
};
type HostelSettlementLine = {
  id: string;
  amount: number;
  approved?: boolean;
  direction?: string;
  lineType?: string;
};
type HostelFeePlan = {
  id: string;
  name: string;
  academicYear?: string;
  allocationId?: string;
  amount?: number;
  billingFrequency?: string;
  curfewTime?: string;
  graceMinutes?: number;
  isActive?: boolean;
  status?: string;
};
type HostelInvoice = {
  id: string;
  invoiceNumber?: string;
  totalAmount?: number;
  paidAmount?: number;
  status?: string;
};
type HostelDuty = {
  id: string;
  shiftName: string;
  staffUserId: string;
  startsAt: string;
  endsAt: string;
  status?: string;
};
function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
export function HostelWorkspace({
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
  const [buildings, setBuildings] = useState<HostelBuilding[]>([]),
    [allocations, setAllocations] = useState<HostelAllocation[]>([]),
    [incidents, setIncidents] = useState<HostelIncident[]>([]),
    [name, setName] = useState(''),
    [building, setBuilding] = useState(''),
    [room, setRoom] = useState(''),
    [capacity, setCapacity] = useState('4'),
    [student, setStudent] = useState(''),
    [bed, setBed] = useState(''),
    [year, setYear] = useState('2026-27'),
    [fee, setFee] = useState('0'),
    [incidentText, setIncidentText] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const [b, a, i] = await Promise.all([
        req('/buildings'),
        req('/allocations'),
        req('/incidents'),
      ]);
      setBuildings(b || []);
      setAllocations(a || []);
      setIncidents(i || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function addBuilding() {
    if (!name.trim()) return;
    try {
      await req('/buildings', {
        method: 'POST',
        body: JSON.stringify({ name, hostelType: 'BOYS' }),
      });
      setName('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function addRoom() {
    const b = building || buildings[0]?.id;
    if (!b || !room.trim()) return;
    try {
      await req('/rooms', {
        method: 'POST',
        body: JSON.stringify({
          buildingId: b,
          roomNumber: room,
          capacity: Number(capacity),
        }),
      });
      setRoom('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function allocate() {
    if (!student || !bed) return;
    try {
      await req('/allocations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student,
          bedId: bed,
          academicYear: year,
          monthlyFee: Number(fee),
        }),
      });
      setStudent('');
      setBed('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function checkout(id: string) {
    try {
      await req(`/allocations/${id}/checkout`, { method: 'POST', body: '{}' });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function incident() {
    if (!incidentText.trim()) return;
    try {
      await req('/incidents', {
        method: 'POST',
        body: JSON.stringify({
          incidentType: 'GENERAL',
          description: incidentText,
          severity: 'LOW',
        }),
      });
      setIncidentText('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const allBeds = buildings.flatMap((b) =>
    (b.rooms || []).flatMap((r) =>
      (r.beds || []).map((x) => ({
        ...x,
        roomNumber: r.roomNumber,
        buildingName: b.name,
      })),
    ),
  );
  return (
    <>
      <section style={{ display: 'grid', gap: 12, maxWidth: 1100 }}>
        <h2>Hostel Management</h2>
        <p>
          Buildings, room/bed inventory, resident allocation, checkout and
          incident log. Records are school-scoped.
        </p>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} onClick={load}>
          Refresh
        </button>
        <fieldset>
          <legend>Create hostel building</legend>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Building name"
          />
          <button disabled={busy || !name.trim()} onClick={addBuilding}>
            Add building
          </button>
        </fieldset>
        <fieldset>
          <legend>Room and beds</legend>
          <select
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
          >
            <option value="">Select building</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder="Room number"
          />
          <input
            type="number"
            min="1"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Bed capacity"
          />
          <button
            disabled={busy || !room.trim() || (!building && !buildings.length)}
            onClick={addRoom}
          >
            Add room / beds
          </button>
        </fieldset>
        <fieldset>
          <legend>Student bed allocation</legend>
          <input
            value={student}
            onChange={(e) => setStudent(e.target.value)}
            placeholder="Student ID"
          />
          <select value={bed} onChange={(e) => setBed(e.target.value)}>
            <option value="">Choose available bed</option>
            {allBeds
              .filter((x) => x.status === 'AVAILABLE')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.buildingName} · {x.roomNumber} / bed {x.bedNumber}
                </option>
              ))}
          </select>
          <input
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="Academic year"
          />
          <input
            type="number"
            min="0"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            placeholder="Monthly hostel fee"
          />
          <button disabled={busy || !student || !bed} onClick={allocate}>
            Allocate bed
          </button>
        </fieldset>
        <fieldset>
          <legend>Report incident</legend>
          <input
            value={incidentText}
            onChange={(e) => setIncidentText(e.target.value)}
            placeholder="Incident summary"
          />
          <button disabled={busy || !incidentText.trim()} onClick={incident}>
            Record
          </button>
        </fieldset>
        <h3>Buildings ({buildings.length})</h3>
        {buildings.map((b) => (
          <article
            key={b.id}
            style={{ border: '1px solid #ddd', borderRadius: 8, padding: 10 }}
          >
            <strong>{b.name}</strong> · {b.hostelType}
            <p>
              Rooms: {b.rooms?.length || 0} · Beds:{' '}
              {b.rooms?.reduce(
                (n: number, r) => n + (r.beds?.length || 0),
                0,
              ) || 0}
            </p>
            {b.rooms?.map((r) => (
              <div key={r.id}>
                Room {r.roomNumber}:{' '}
                {r.beds?.map((x) => (
                  <span key={x.id} style={{ marginRight: 8 }}>
                    {x.bedNumber} ({x.status})
                  </span>
                ))}
              </div>
            ))}
          </article>
        ))}
        <h3>
          Resident allocations (
          {allocations.filter((a) => a.status === 'ACTIVE').length} active)
        </h3>
        {allocations.map((a) => (
          <article
            key={a.id}
            style={{ border: '1px solid #ddd', borderRadius: 8, padding: 10 }}
          >
            Student {a.studentId} · Room {a.bed?.room?.roomNumber} / Bed{' '}
            {a.bed?.bedNumber} · ₹{a.monthlyFee}/month · {a.status}
            {a.status === 'ACTIVE' && (
              <button disabled={busy} onClick={() => checkout(a.id)}>
                Check out
              </button>
            )}
          </article>
        ))}
        <h3>Incidents ({incidents.length})</h3>
        {incidents.map((i) => (
          <article key={i.id}>
            {i.incidentType} · {i.severity} ·{' '}
            {new Date(i.occurredAt).toLocaleString()} — {i.description}
          </article>
        ))}
      </section>
      <HostelAttendanceWorkspace
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <HostelVisitorGatePassWorkspace
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <HostelLeaveWorkspace
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <HostelCapacityWaitlistWorkspace
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
      <HostelFinanceDutyMaintenanceWorkspace
        apiBase={apiBase}
        organizationId={organizationId}
        schoolId={schoolId}
        token={token}
      />
    </>
  );
}

type Props = {
  apiBase: string;
  organizationId: string;
  schoolId: string;
  token: string;
};
function HostelAttendanceWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [buildings, setBuildings] = useState<HostelBuilding[]>([]),
    [allocations, setAllocations] = useState<HostelAllocation[]>([]),
    [sessions, setSessions] = useState<HostelAttendanceSession[]>([]),
    [policies, setPolicies] = useState<HostelCurfewPolicy[]>([]),
    [curfewEvents, setCurfewEvents] = useState<HostelCurfewEvent[]>([]),
    [rounds, setRounds] = useState<HostelAttendanceRound[]>([]),
    [escalations, setEscalations] = useState<HostelEscalation[]>([]);
  const [buildingId, setBuildingId] = useState(''),
    [sessionType, setSessionType] = useState('NIGHT'),
    [sessionDate, setSessionDate] = useState(
      new Date().toISOString().slice(0, 10),
    ),
    [sessionId, setSessionId] = useState(''),
    [policyName, setPolicyName] = useState('Standard curfew'),
    [curfewTime, setCurfewTime] = useState('21:00'),
    [graceMinutes, setGraceMinutes] = useState('15'),
    [expectedReturnAt, setExpectedReturnAt] = useState(''),
    [lateReason, setLateReason] = useState(''),
    [roundScheduledAt, setRoundScheduledAt] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const [b, a, s, p, c, n, e] = await Promise.all([
        req('/buildings'),
        req('/allocations'),
        req(`/attendance/sessions?date=${sessionDate}`),
        req('/curfew/policies'),
        req('/curfew/events'),
        req('/night-checks'),
        req('/safety/escalations'),
      ]);
      setBuildings(b || []);
      setAllocations(a || []);
      setSessions(s || []);
      setPolicies(p || []);
      setCurfewEvents(c || []);
      setRounds(n || []);
      setEscalations(e || []);
      if (!buildingId && b?.length) setBuildingId(b[0].id);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const activeResidents = allocations.filter((a) => a.status === 'ACTIVE');
  async function createSession() {
    try {
      const s = await req('/attendance/sessions', {
        method: 'POST',
        body: JSON.stringify({ buildingId, sessionDate, sessionType }),
      });
      setSessionId(s.id);
      setNotice('Roll-call session opened and active resident roster loaded.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function markSession(session: HostelAttendanceSession) {
    setSessionId(session.id);
    setNotice(`Selected ${session.sessionType} roll-call session.`);
  }
  async function markAll(sessionIdValue: string, status: string) {
    try {
      const current = sessions.find((s) => s.id === sessionIdValue);
      const records = (current?.records || []).map((r) => ({
        allocationId: r.allocationId,
        status,
        note: status === 'PRESENT' ? 'Checked by hostel staff' : '',
      }));
      if (!records.length)
        throw new Error('No resident records are available in this session.');
      await req(`/attendance/sessions/${sessionIdValue}/records`, {
        method: 'POST',
        body: JSON.stringify({ records }),
      });
      setNotice(`Updated ${records.length} roll-call records.`);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function markOne(
    sessionIdValue: string,
    allocationId: string,
    status: string,
  ) {
    try {
      await req(`/attendance/sessions/${sessionIdValue}/records`, {
        method: 'POST',
        body: JSON.stringify({ records: [{ allocationId, status }] }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function closeSession(id: string) {
    try {
      await req(`/attendance/sessions/${id}/close`, {
        method: 'POST',
        body: '{}',
      });
      setNotice('Roll-call session closed.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function verifyAbsence(recordId: string) {
    const note = window.prompt(
      'Describe how the absence was verified (e.g. room checked, warden contacted):',
    );
    if (!note) return;
    try {
      await req(`/attendance/records/${recordId}/verify-absence`, {
        method: 'POST',
        body: JSON.stringify({ verificationNote: note }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createPolicy() {
    try {
      await req('/curfew/policies', {
        method: 'POST',
        body: JSON.stringify({
          buildingId,
          name: policyName,
          curfewTime,
          graceMinutes: Number(graceMinutes),
          effectiveFrom: sessionDate,
          isActive: true,
        }),
      });
      setNotice('Curfew policy saved.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function recordLate() {
    if (!expectedReturnAt) return;
    try {
      await req('/curfew/events', {
        method: 'POST',
        body: JSON.stringify({
          allocationId: lateAllocation,
          policyId: policies[0]?.id,
          expectedReturnAt: new Date(expectedReturnAt).toISOString(),
          reason: lateReason,
        }),
      });
      setExpectedReturnAt('');
      setLateReason('');
      setNotice(
        'Late return recorded as open until actual arrival is confirmed.',
      );
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const [lateAllocation, setLateAllocation] = useState('');
  async function resolveLate(id: string) {
    const actual = window.prompt(
      'Actual return date/time (ISO or local date/time):',
    );
    if (!actual) return;
    try {
      await req(`/curfew/events/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          actualReturnAt: new Date(actual).toISOString(),
          reason: 'Actual arrival confirmed by hostel staff',
        }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function startRound() {
    if (!roundScheduledAt) return;
    try {
      await req('/night-checks', {
        method: 'POST',
        body: JSON.stringify({
          buildingId,
          scheduledAt: new Date(roundScheduledAt).toISOString(),
        }),
      });
      setNotice('Night-check round started.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function updateNightEntry(
    roundId: string,
    allocationId: string,
    result: string,
  ) {
    try {
      await req(`/night-checks/${roundId}/entries`, {
        method: 'POST',
        body: JSON.stringify({
          entries: [
            {
              allocationId,
              result,
              notes:
                result === 'NOT_IN_ROOM'
                  ? 'Resident not located at assigned bed; verify immediately.'
                  : undefined,
            },
          ],
        }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function completeRound(id: string) {
    try {
      await req(`/night-checks/${id}/complete`, { method: 'POST', body: '{}' });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function verifyEscalation(id: string) {
    const verifiedLocation = window.prompt(
      'Enter verified resident location / verification outcome:',
    );
    if (!verifiedLocation) return;
    try {
      await req(`/safety/escalations/${id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verifiedLocation }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function resolveEscalation(id: string) {
    const resolution = window.prompt('Enter final resolution:');
    if (!resolution) return;
    try {
      await req(`/safety/escalations/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution }),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const style: React.CSSProperties = {
    border: '1px solid #d5dbe3',
    borderRadius: 8,
    padding: 12,
    display: 'grid',
    gap: 8,
  };
  const field: React.CSSProperties = { padding: 8, maxWidth: 360 };
  return (
    <section style={{ display: 'grid', gap: 14, maxWidth: 1180 }}>
      <h2>Hostel Attendance & Night Safety</h2>
      <p>
        Manage resident roll-call, curfew policies, late returns and documented
        night-check rounds. An unverified absence is not automatically
        classified as a missing-student incident.
      </p>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button disabled={busy} onClick={load}>
        Refresh hostel operations
      </button>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
          gap: 8,
        }}
      >
        {[
          ['Active residents', activeResidents.length],
          ['Roll-call sessions', sessions.length],
          ['Curfew policies', policies.length],
          [
            'Open late returns',
            curfewEvents.filter((x) => x.status === 'OPEN').length,
          ],
          ['Night rounds', rounds.length],
          [
            'Open safety escalations',
            escalations.filter((x) => x.status !== 'RESOLVED').length,
          ],
        ].map(([k, v]) => (
          <div key={String(k)} style={style}>
            <strong>{k}</strong>
            <span style={{ fontSize: 24 }}>{v}</span>
          </div>
        ))}
      </div>
      <fieldset style={style}>
        <legend>Resident roll-call</legend>
        <label>
          Hostel building{' '}
          <select
            style={field}
            value={buildingId}
            onChange={(e) => setBuildingId(e.target.value)}
          >
            <option value="">Select building</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Session date{' '}
          <input
            style={field}
            type="date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
          />
        </label>
        <label>
          Session{' '}
          <select
            style={field}
            value={sessionType}
            onChange={(e) => setSessionType(e.target.value)}
          >
            <option value="MORNING">Morning</option>
            <option value="EVENING">Evening</option>
            <option value="NIGHT">Night</option>
          </select>
        </label>
        <button disabled={busy || !buildingId} onClick={createSession}>
          Open / load roll-call
        </button>
        {sessions.map((s) => (
          <article key={s.id} style={style}>
            <strong>
              {s.sessionType} · {new Date(s.sessionDate).toLocaleDateString()} ·{' '}
              {s.status}
            </strong>
            <p>{s.records?.length || 0} resident records</p>
            <button onClick={() => markSession(s)}>Select session</button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                disabled={s.status !== 'OPEN'}
                onClick={() => markAll(s.id, 'PRESENT')}
              >
                Mark all present
              </button>
              <button
                disabled={s.status !== 'OPEN'}
                onClick={() => markAll(s.id, 'NOT_VERIFIED')}
              >
                Reset unverified
              </button>
              <button
                disabled={s.status !== 'OPEN'}
                onClick={() => closeSession(s.id)}
              >
                Close session
              </button>
            </div>
            {s.records?.map((r) => (
              <div
                key={r.id}
                style={{ borderTop: '1px solid #eee', paddingTop: 6 }}
              >
                Resident allocation {r.allocationId} ·{' '}
                <strong>{r.status}</strong>{' '}
                {s.status === 'OPEN' && (
                  <>
                    <button
                      onClick={() => markOne(s.id, r.allocationId, 'PRESENT')}
                    >
                      Present
                    </button>
                    <button
                      onClick={() => markOne(s.id, r.allocationId, 'ABSENT')}
                    >
                      Absent
                    </button>
                    <button
                      onClick={() => markOne(s.id, r.allocationId, 'LATE')}
                    >
                      Late
                    </button>
                    <button
                      onClick={() => markOne(s.id, r.allocationId, 'ON_LEAVE')}
                    >
                      On leave
                    </button>
                  </>
                )}{' '}
                {r.status === 'ABSENT' && !r.absenceVerifiedAt && (
                  <button onClick={() => verifyAbsence(r.id)}>
                    Verify absence
                  </button>
                )}{' '}
                {r.absenceVerifiedAt && <small> · Absence verified</small>}
              </div>
            ))}
          </article>
        ))}
        {sessionId && <p>Selected session: {sessionId}</p>}
      </fieldset>
      <fieldset style={style}>
        <legend>Curfew policy</legend>
        <input
          style={field}
          value={policyName}
          onChange={(e) => setPolicyName(e.target.value)}
          placeholder="Policy name"
        />
        <label>
          Curfew time{' '}
          <input
            style={field}
            type="time"
            value={curfewTime}
            onChange={(e) => setCurfewTime(e.target.value)}
          />
        </label>
        <label>
          Grace minutes{' '}
          <input
            style={field}
            type="number"
            min="0"
            max="240"
            value={graceMinutes}
            onChange={(e) => setGraceMinutes(e.target.value)}
          />
        </label>
        <button disabled={!buildingId} onClick={createPolicy}>
          Save curfew policy
        </button>
        {policies.map((p) => (
          <div key={p.id}>
            {p.name} · {p.curfewTime} · {p.graceMinutes} min grace ·{' '}
            {p.isActive ? 'Active' : 'Inactive'}
          </div>
        ))}
      </fieldset>
      <fieldset style={style}>
        <legend>Record a late return</legend>
        <select
          style={field}
          value={lateAllocation}
          onChange={(e) => setLateAllocation(e.target.value)}
        >
          <option value="">Select resident allocation</option>
          {activeResidents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.studentId} · {a.bed?.room?.roomNumber}/{a.bed?.bedNumber}
            </option>
          ))}
        </select>
        <label>
          Expected return{' '}
          <input
            style={field}
            type="datetime-local"
            value={expectedReturnAt}
            onChange={(e) => setExpectedReturnAt(e.target.value)}
          />
        </label>
        <input
          style={field}
          value={lateReason}
          onChange={(e) => setLateReason(e.target.value)}
          placeholder="Reason / context if known"
        />
        <button
          disabled={!lateAllocation || !expectedReturnAt}
          onClick={recordLate}
        >
          Record expected late return
        </button>
        {curfewEvents.map((e) => (
          <div
            key={e.id}
            style={{ borderTop: '1px solid #eee', paddingTop: 6 }}
          >
            Allocation {e.allocationId} · {e.status} · {e.minutesLate} minutes
            late{' '}
            {e.status === 'OPEN' && (
              <button onClick={() => resolveLate(e.id)}>Confirm arrival</button>
            )}
          </div>
        ))}
      </fieldset>
      <fieldset style={style}>
        <legend>Night-check rounds</legend>
        <label>
          Scheduled time{' '}
          <input
            style={field}
            type="datetime-local"
            value={roundScheduledAt}
            onChange={(e) => setRoundScheduledAt(e.target.value)}
          />
        </label>
        <button
          disabled={!buildingId || !roundScheduledAt}
          onClick={startRound}
        >
          Start night-check round
        </button>
        {rounds.map((round) => (
          <article key={round.id} style={style}>
            <strong>
              {round.status} · {new Date(round.scheduledAt).toLocaleString()}
            </strong>
            <p>{round.entries?.length || 0} resident checks</p>
            {round.entries?.map((entry) => (
              <div
                key={entry.id}
                style={{ borderTop: '1px solid #eee', paddingTop: 6 }}
              >
                Allocation {entry.allocationId} · {entry.result}{' '}
                {round.status === 'IN_PROGRESS' && (
                  <>
                    <button
                      onClick={() =>
                        updateNightEntry(
                          round.id,
                          entry.allocationId,
                          'PRESENT',
                        )
                      }
                    >
                      Present
                    </button>
                    <button
                      onClick={() =>
                        updateNightEntry(
                          round.id,
                          entry.allocationId,
                          'NOT_IN_ROOM',
                        )
                      }
                    >
                      Not in room
                    </button>
                    <button
                      onClick={() =>
                        updateNightEntry(
                          round.id,
                          entry.allocationId,
                          'NOT_CHECKED',
                        )
                      }
                    >
                      Not checked
                    </button>
                  </>
                )}
              </div>
            ))}
            {round.status === 'IN_PROGRESS' && (
              <button onClick={() => completeRound(round.id)}>
                Complete round
              </button>
            )}
          </article>
        ))}
      </fieldset>
      <fieldset style={style}>
        <legend>Safety verification and escalation</legend>
        <p>
          Night-check “not in room” observations create a verification task, not
          a confirmed missing-person status.
        </p>
        {escalations.map((e) => (
          <article key={e.id} style={style}>
            <strong>
              {e.severity} · {e.status}
            </strong>
            <p>{e.summary}</p>
            <small>
              Allocation {e.allocationId} ·{' '}
              {new Date(e.createdAt).toLocaleString()}
            </small>
            {e.status !== 'RESOLVED' && (
              <div>
                <button onClick={() => verifyEscalation(e.id)}>
                  Record verification
                </button>
                <button onClick={() => resolveEscalation(e.id)}>Resolve</button>
              </div>
            )}
            {e.resolution && <p>Resolution: {e.resolution}</p>}
          </article>
        ))}
      </fieldset>
    </section>
  );
}

function HostelVisitorGatePassWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [allocations, setAllocations] = useState<HostelAllocation[]>([]),
    [visitors, setVisitors] = useState<HostelVisitor[]>([]),
    [passes, setPasses] = useState<HostelPass[]>([]);
  const [allocationId, setAllocationId] = useState(''),
    [visitorName, setVisitorName] = useState(''),
    [visitorPhone, setVisitorPhone] = useState(''),
    [identityType, setIdentityType] = useState(''),
    [identityLast4, setIdentityLast4] = useState(''),
    [purpose, setPurpose] = useState('');
  const [leaveRequestId, setLeaveRequestId] = useState(''),
    [validFrom, setValidFrom] = useState(''),
    [validUntil, setValidUntil] = useState(''),
    [outpassPurpose, setOutpassPurpose] = useState('');
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const [a, v, g] = await Promise.all([
        req('/allocations'),
        req('/visitors'),
        req('/gate-passes'),
      ]);
      setAllocations((a || []).filter((x: HostelAllocation) => x.status === 'ACTIVE'));
      setVisitors(v || []);
      setPasses(g || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function registerVisitor() {
    try {
      await req('/visitors', {
        method: 'POST',
        body: JSON.stringify({
          allocationId,
          visitorName,
          visitorPhone: visitorPhone || undefined,
          identityType: identityType || undefined,
          identityLast4: identityLast4 || undefined,
          purpose,
        }),
      });
      setVisitorName('');
      setVisitorPhone('');
      setIdentityType('');
      setIdentityLast4('');
      setPurpose('');
      setNotice(
        'Visitor request registered; approval is required before entry.',
      );
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function decideVisitor(id: string, decision: 'APPROVED' | 'DENIED') {
    try {
      let body: Record<string, string> = {
        decision,
        note: decision === 'DENIED' ? 'Access not authorized' : '',
      };
      if (decision === 'APPROVED') {
        const from = window.prompt(
          'Pass valid from (ISO date/time):',
          new Date().toISOString(),
        );
        if (!from) return;
        const until = window.prompt(
          'Pass valid until (ISO date/time):',
          new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        );
        if (!until) return;
        body = {
          decision,
          validFrom: new Date(from).toISOString(),
          validUntil: new Date(until).toISOString(),
        };
      }
      await req(`/visitors/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setNotice(`Visitor request ${decision.toLowerCase()}.`);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function visitorAction(id: string, action: 'check-in' | 'check-out') {
    try {
      await req(`/visitors/${id}/${action}`, { method: 'POST', body: '{}' });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function requestOutpass() {
    try {
      await req('/gate-passes/outpass', {
        method: 'POST',
        body: JSON.stringify({
          allocationId,
          leaveRequestId,
          validFrom: new Date(validFrom).toISOString(),
          validUntil: new Date(validUntil).toISOString(),
          purpose: outpassPurpose,
        }),
      });
      setNotice('Outpass request created; warden approval is required.');
      setLeaveRequestId('');
      setOutpassPurpose('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function passAction(
    id: string,
    action: string,
    body: Record<string, string> = {},
  ) {
    try {
      await req(`/gate-passes/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const panel: React.CSSProperties = {
    border: '1px solid #d5dbe3',
    borderRadius: 8,
    padding: 12,
    display: 'grid',
    gap: 8,
  };
  const field: React.CSSProperties = { padding: 8, maxWidth: 420 };
  return (
    <section style={{ display: 'grid', gap: 14, maxWidth: 1180 }}>
      <h2>Hostel Visitors & Gate-pass</h2>
      <p>
        Visitor access requires auditable approval and a time-bounded pass. Only
        identity type and last four characters are collected; do not enter or
        store full government identity numbers. Resident outpasses require an
        already-approved leave request.
      </p>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button disabled={busy} onClick={load}>
        Refresh visitor and gate-pass register
      </button>
      <fieldset style={panel}>
        <legend>Register visitor</legend>
        <label>
          Host resident{' '}
          <select
            style={field}
            value={allocationId}
            onChange={(e) => setAllocationId(e.target.value)}
          >
            <option value="">Select active resident</option>
            {allocations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.studentId} · {a.bed?.room?.building?.name || 'Hostel'} /{' '}
                {a.bed?.room?.roomNumber || ''}
              </option>
            ))}
          </select>
        </label>
        <input
          style={field}
          value={visitorName}
          onChange={(e) => setVisitorName(e.target.value)}
          placeholder="Visitor full name"
        />
        <input
          style={field}
          value={visitorPhone}
          onChange={(e) => setVisitorPhone(e.target.value)}
          placeholder="Contact number (optional)"
        />
        <input
          style={field}
          value={identityType}
          onChange={(e) => setIdentityType(e.target.value)}
          placeholder="Identity type (optional)"
        />
        <input
          style={field}
          maxLength={4}
          value={identityLast4}
          onChange={(e) => setIdentityLast4(e.target.value)}
          placeholder="Identity last 4 only"
        />
        <input
          style={field}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          placeholder="Visit purpose"
        />
        <button
          disabled={
            busy ||
            !allocationId ||
            visitorName.trim().length < 2 ||
            purpose.trim().length < 3
          }
          onClick={registerVisitor}
        >
          Register for approval
        </button>
      </fieldset>
      <fieldset style={panel}>
        <legend>Visitor approvals and gate log ({visitors.length})</legend>
        {visitors.map((v) => (
          <article key={v.id} style={panel}>
            <strong>
              {v.visitorName} · {v.status}
            </strong>
            <div>
              Resident allocation: {v.allocationId} · Purpose: {v.purpose}
            </div>
            <small>
              {v.visitorPhone || 'No phone'} · {v.identityType || 'No ID type'}{' '}
              {v.identityLast4 ? `ending ${v.identityLast4}` : ''}
            </small>
            {v.gatePass && (
              <div>
                Pass: {v.gatePass.passCode} · {v.gatePass.status} · Valid until{' '}
                {new Date(v.gatePass.validUntil).toLocaleString()}
              </div>
            )}
            {v.status === 'PENDING' && (
              <div>
                <button onClick={() => decideVisitor(v.id, 'APPROVED')}>
                  Approve with time window
                </button>
                <button onClick={() => decideVisitor(v.id, 'DENIED')}>
                  Deny
                </button>
                <button
                  onClick={async () => {
                    try {
                      await req(`/visitors/${v.id}/decision`, {
                        method: 'POST',
                        body: JSON.stringify({
                          decision: 'BLOCKED',
                          note: 'Visitor blocked by authorized staff',
                        }),
                      });
                      await load();
                    } catch (e: unknown) {
                      setError(getErrorMessage(e));
                    }
                  }}
                >
                  Block
                </button>
              </div>
            )}
            {v.status === 'APPROVED' && (
              <button onClick={() => visitorAction(v.id, 'check-in')}>
                Gate check-in
              </button>
            )}
            {v.status === 'CHECKED_IN' && (
              <button onClick={() => visitorAction(v.id, 'check-out')}>
                Gate check-out
              </button>
            )}
          </article>
        ))}
      </fieldset>
      <fieldset style={panel}>
        <legend>Resident outpass — existing approved leave only</legend>
        <select
          style={field}
          value={allocationId}
          onChange={(e) => setAllocationId(e.target.value)}
        >
          <option value="">Select resident</option>
          {allocations.map((a) => (
            <option key={a.id} value={a.id}>
              {a.studentId}
            </option>
          ))}
        </select>
        <input
          style={field}
          value={leaveRequestId}
          onChange={(e) => setLeaveRequestId(e.target.value)}
          placeholder="Approved HostelLeaveRequest ID"
        />
        <label>
          Pass valid from{' '}
          <input
            style={field}
            type="datetime-local"
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
          />
        </label>
        <label>
          Pass valid until{' '}
          <input
            style={field}
            type="datetime-local"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
        </label>
        <input
          style={field}
          value={outpassPurpose}
          onChange={(e) => setOutpassPurpose(e.target.value)}
          placeholder="Outpass purpose"
        />
        <button
          disabled={
            !allocationId ||
            !leaveRequestId ||
            !validFrom ||
            !validUntil ||
            !outpassPurpose.trim()
          }
          onClick={requestOutpass}
        >
          Create outpass request
        </button>
        <p>
          Leave approval and guardian communication remain in the existing
          workflow and P568 scope.
        </p>
      </fieldset>
      <fieldset style={panel}>
        <legend>Resident gate-pass lifecycle ({passes.length})</legend>
        {passes
          .filter((p) => p.passType === 'RESIDENT_OUT')
          .map((p) => (
            <article key={p.id} style={panel}>
              <strong>
                {p.passCode} · {p.status}
              </strong>
              <div>
                Allocation {p.allocationId} · {p.purpose}
              </div>
              <small>
                {new Date(p.validFrom).toLocaleString()} –{' '}
                {new Date(p.validUntil).toLocaleString()}
              </small>
              {p.status === 'PENDING' && (
                <button
                  onClick={() =>
                    passAction(p.id, 'decision', { decision: 'APPROVED' })
                  }
                >
                  Approve outpass
                </button>
              )}
              {p.status === 'APPROVED' && (
                <button onClick={() => passAction(p.id, 'depart')}>
                  Record departure
                </button>
              )}
              {p.status === 'CHECKED_OUT' && (
                <button onClick={() => passAction(p.id, 'return')}>
                  Record return
                </button>
              )}
            </article>
          ))}
      </fieldset>
    </section>
  );
}

function HostelLeaveWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [leaves, setLeaves] = useState<HostelLeave[]>([]),
    [events, setEvents] = useState<Record<string, HostelLeaveEvent[]>>({}),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const rows = await req('/leave-requests');
      setLeaves(rows || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function decision(id: string, decision: 'APPROVED' | 'DENIED') {
    const note = window.prompt(
      decision === 'APPROVED' ? 'Optional approval note' : 'Reason for denial',
    );
    if (note === null) return;
    try {
      await req(`/leave-requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, note }),
      });
      setNotice(
        decision === 'APPROVED'
          ? 'Leave approved and resident gate-pass issued.'
          : 'Leave request denied.',
      );
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function returned(id: string) {
    const note = window.prompt('Return check-in note (optional):') || '';
    try {
      await req(`/leave-requests/${id}/return`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      });
      setNotice('Resident return recorded; gate-pass closed.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function loadEvents(id: string) {
    try {
      const rows = await req(`/leave-requests/${id}/notifications`);
      setEvents((x) => ({ ...x, [id]: rows || [] }));
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const panel: React.CSSProperties = {
    border: '1px solid #d5dbe3',
    borderRadius: 8,
    padding: 12,
    display: 'grid',
    gap: 8,
  };
  return (
    <section style={{ display: 'grid', gap: 12, maxWidth: 1100 }}>
      <h2>Hostel Leave & Return Check-in</h2>
      <p>
        Review guardian-submitted leave requests, issue the linked resident
        gate-pass on approval, monitor late returns and verify hostel re-entry.
        Guardian notifications are sent only where explicit leave consent and
        channel preferences allow.
      </p>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button disabled={busy} onClick={load}>
        Refresh leave register
      </button>
      <div style={panel}>
        <strong>Leave requests ({leaves.length})</strong>
        {leaves.length === 0 ? (
          <p>No leave requests found.</p>
        ) : (
          leaves.map((l) => (
            <article key={l.id} style={panel}>
              <strong>
                {l.status.replaceAll('_', ' ')} · Student {l.studentId}
              </strong>
              <div>
                Departure: {new Date(l.requestedDeparture).toLocaleString()}
              </div>
              <div>
                Expected return: {new Date(l.expectedReturn).toLocaleString()}
              </div>
              <div>Reason: {l.reason}</div>
              {l.destination && <div>Destination: {l.destination}</div>}
              {l.contactNumber && <div>Contact: {l.contactNumber}</div>}
              {l.decisionNote && <div>Warden note: {l.decisionNote}</div>}
              {l.gatePass && (
                <div>
                  Pass {l.gatePass.passCode} · {l.gatePass.status}
                </div>
              )}
              {l.actualReturnAt && (
                <div>
                  Actual return: {new Date(l.actualReturnAt).toLocaleString()}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {l.status === 'PENDING' && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => decision(l.id, 'APPROVED')}
                    >
                      Approve & issue pass
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => decision(l.id, 'DENIED')}
                    >
                      Deny
                    </button>
                  </>
                )}
                {['APPROVED', 'LATE_RETURN'].includes(l.status) &&
                  l.gatePass?.status === 'CHECKED_OUT' && (
                    <button disabled={busy} onClick={() => returned(l.id)}>
                      Verify return check-in
                    </button>
                  )}
                <button onClick={() => loadEvents(l.id)}>
                  Notification delivery log
                </button>
              </div>
              {events[l.id] && (
                <div style={{ borderTop: '1px solid #ddd', paddingTop: 8 }}>
                  <strong>Notification events</strong>
                  {events[l.id].map((ev) => (
                    <div key={ev.id}>
                      {ev.eventType} · {ev.channel} · {ev.status}
                      {ev.delivery
                        ? ` · provider ${ev.delivery.status} · attempts ${ev.delivery.attempts}`
                        : ''}
                      {ev.lastError ? ` · ${ev.lastError}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function HostelCapacityWaitlistWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [capacity, setCapacity] = useState<HostelCapacity | null>(null),
    [waitlist, setWaitlist] = useState<HostelWaitlistEntry[]>([]),
    [allocations, setAllocations] = useState<HostelAllocation[]>([]),
    [beds, setBeds] = useState<HostelBed[]>([]),
    [studentId, setStudentId] = useState(''),
    [academicYear, setAcademicYear] = useState('2026-27'),
    [priority, setPriority] = useState('100'),
    [hostelType, setHostelType] = useState('ANY'),
    [allocationId, setAllocationId] = useState(''),
    [toBedId, setToBedId] = useState(''),
    [reason, setReason] = useState(''),
    [checkoutId, setCheckoutId] = useState(''),
    [settlement, setSettlement] = useState(''),
    [settlementAmount, setSettlementAmount] = useState('0'),
    [settlementDirection, setSettlementDirection] = useState('CHARGE'),
    [settlementLines, setSettlementLines] = useState<HostelSettlementLine[]>([]),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    setBusy(true);
    setError('');
    try {
      const [c, w, a, b] = await Promise.all([
        req('/capacity'),
        req('/waitlist'),
        req('/allocations'),
        req('/buildings'),
      ]);
      setCapacity(c);
      setWaitlist(w || []);
      setAllocations(a || []);
      setBeds(
        (b || []).flatMap((x: HostelBuilding) =>
          (x.rooms || []).flatMap((r) =>
            (r.beds || []).map((bed) => ({
              ...bed,
              roomNumber: r.roomNumber,
              buildingName: x.name,
            })),
          ),
        ),
      );
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function addWaitlist() {
    try {
      await req('/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          academicYear,
          priority: Number(priority),
          requestedHostelType: hostelType,
          eligibilityStatus: 'ELIGIBLE',
        }),
      });
      setStudentId('');
      setNotice('Student added to the prioritized hostel waitlist.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function transfer() {
    try {
      await req('/transfers', {
        method: 'POST',
        body: JSON.stringify({ allocationId, toBedId, reason }),
      });
      setNotice('Bed transfer completed and audited.');
      setAllocationId('');
      setToBedId('');
      setReason('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function offer(entry: HostelWaitlistEntry) {
    const bed = beds.find((x) => x.status === 'AVAILABLE');
    if (!bed) {
      setError('No available bed to offer.');
      return;
    }
    try {
      await req(`/waitlist/${entry.id}/offer`, {
        method: 'POST',
        body: JSON.stringify({
          bedId: bed.id,
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
        }),
      });
      setNotice(`Offer created for ${entry.studentId}.`);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function accept(id: string) {
    try {
      await req(`/waitlist/${id}/accept`, { method: 'POST', body: '{}' });
      setNotice('Waitlist offer accepted and bed allocated.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function saveCheckout() {
    if (!allocationId) return;
    try {
      const result = await req(
        `/allocations/${allocationId}/checkout-workflow`,
        {
          method: 'POST',
          body: JSON.stringify({
            keysReturned: true,
            inventoryCleared: true,
            damageAssessed: true,
            duesCleared: true,
            depositReviewed: true,
            notes: 'Clearance completed by hostel office',
            settlementLines:
              Number(settlementAmount) > 0
                ? [
                    {
                      lineType:
                        settlementDirection === 'REFUND'
                          ? 'DEPOSIT_REFUND'
                          : 'OTHER',
                      description:
                        settlement.trim() || 'Hostel checkout settlement',
                      amount: Number(settlementAmount),
                      direction: settlementDirection,
                    },
                  ]
                : [],
          }),
        },
      );
      setCheckoutId(result.id);
      setSettlementLines(result.settlementLines || []);
      setNotice(
        'Checkout checklist saved. Approve each settlement line before final checkout approval.',
      );
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const panel: React.CSSProperties = {
    border: '1px solid #d5dbe3',
    borderRadius: 8,
    padding: 12,
    display: 'grid',
    gap: 8,
  };
  const field: React.CSSProperties = { padding: 8, maxWidth: 420 };
  return (
    <section style={{ display: 'grid', gap: 12, maxWidth: 1180 }}>
      <h2>Hostel Capacity, Transfers & Waitlist</h2>
      <p>
        Capacity counts reflect current bed status. Transfers and waitlist
        acceptance use school-scoped transactional checks.
      </p>
      {error && (
        <p role="alert" style={{ color: '#b42318' }}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button disabled={busy} onClick={load}>
        Refresh capacity and waitlist
      </button>
      {capacity && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))',
            gap: 8,
          }}
        >
          {[
            ['Total', capacity.total],
            ['Occupied', capacity.occupied],
            ['Reserved', capacity.reserved],
            ['Available', capacity.available],
            ['Maintenance', capacity.maintenance],
            ['Out of service', capacity.outOfService],
          ].map(([label, value]) => (
            <article key={String(label)} style={panel}>
              <strong>{label}</strong>
              <span>{value}</span>
            </article>
          ))}
        </div>
      )}
      <fieldset style={panel}>
        <legend>Transfer resident to another bed</legend>
        <select
          style={field}
          value={allocationId}
          onChange={(e) => setAllocationId(e.target.value)}
        >
          <option value="">Active resident allocation</option>
          {allocations
            .filter((a) => a.status === 'ACTIVE')
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.studentId} · {a.bed?.room?.roomNumber}/{a.bed?.bedNumber}
              </option>
            ))}
        </select>
        <select
          style={field}
          value={toBedId}
          onChange={(e) => setToBedId(e.target.value)}
        >
          <option value="">Available destination bed</option>
          {beds
            .filter((b) => b.status === 'AVAILABLE')
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.buildingName} · {b.roomNumber}/{b.bedNumber}
              </option>
            ))}
        </select>
        <input
          style={field}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Transfer reason"
        />
        <button
          disabled={
            busy || !allocationId || !toBedId || reason.trim().length < 3
          }
          onClick={transfer}
        >
          Transfer bed
        </button>
      </fieldset>
      <fieldset style={panel}>
        <legend>Add student to waitlist</legend>
        <input
          style={field}
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          placeholder="Student ID"
        />
        <input
          style={field}
          value={academicYear}
          onChange={(e) => setAcademicYear(e.target.value)}
          placeholder="Academic year"
        />
        <select
          style={field}
          value={hostelType}
          onChange={(e) => setHostelType(e.target.value)}
        >
          <option>ANY</option>
          <option>BOYS</option>
          <option>GIRLS</option>
          <option>MIXED</option>
        </select>
        <input
          style={field}
          type="number"
          min="1"
          max="1000"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          placeholder="Priority (lower first)"
        />
        <button disabled={busy || !studentId.trim()} onClick={addWaitlist}>
          Add to waitlist
        </button>
      </fieldset>
      <div style={panel}>
        <strong>Waitlist ({waitlist.length})</strong>
        <button
          disabled={busy}
          onClick={async () => {
            try {
              const result = await req('/waitlist/expire-offers', {
                method: 'POST',
                body: '{}',
              });
              setNotice(`${result.expiredCount} expired offers processed.`);
              await load();
            } catch (e: unknown) {
              setError(getErrorMessage(e));
            }
          }}
        >
          Process expired offers
        </button>
        {waitlist.map((w) => (
          <article key={w.id} style={panel}>
            Student {w.studentId} · {w.academicYear} · Priority {w.priority} ·{' '}
            {w.status} · {w.eligibilityStatus}
            {w.status === 'WAITLISTED' && (
              <button
                disabled={busy || !beds.some((b) => b.status === 'AVAILABLE')}
                onClick={() => offer(w)}
              >
                Offer next available bed
              </button>
            )}
            {w.status === 'ACCEPTED' && <span>Bed allocation accepted</span>}
            {w.status === 'OFFERED' && (
              <>
                <div>
                  Offer expires:{' '}
                  {w.offerExpiresAt
                    ? new Date(w.offerExpiresAt).toLocaleString()
                    : '—'}
                </div>
                <button disabled={busy} onClick={() => accept(w.id)}>
                  Accept offer / allocate
                </button>
                <button
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await req(`/waitlist/${w.id}/decline`, {
                        method: 'POST',
                        body: '{}',
                      });
                      setNotice(
                        'Waitlist offer declined; bed released for the next eligible entry.',
                      );
                      await load();
                    } catch (e: unknown) {
                      setError(getErrorMessage(e));
                    }
                  }}
                >
                  Decline offer
                </button>
              </>
            )}
          </article>
        ))}
      </div>
      <fieldset style={panel}>
        <legend>
          Checkout clearance (financial lines require separate approval)
        </legend>
        <select
          style={field}
          value={allocationId}
          onChange={(e) => setAllocationId(e.target.value)}
        >
          <option value="">Active resident allocation</option>
          {allocations
            .filter((a) => a.status === 'ACTIVE')
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.studentId} · {a.id}
              </option>
            ))}
        </select>
        <button disabled={busy || !allocationId} onClick={saveCheckout}>
          Save completed clearance checklist
        </button>
        {checkoutId && (
          <div style={panel}>
            Checkout workflow: {checkoutId}
            <input
              style={field}
              value={settlement}
              onChange={(e) => setSettlement(e.target.value)}
              placeholder="Settlement description"
            />
            <input
              style={field}
              type="number"
              min="0"
              value={settlementAmount}
              onChange={(e) => setSettlementAmount(e.target.value)}
              placeholder="Amount in INR"
            />
            <select
              style={field}
              value={settlementDirection}
              onChange={(e) => setSettlementDirection(e.target.value)}
            >
              <option value="CHARGE">Charge / deduction</option>
              <option value="REFUND">Refund / deposit return</option>
            </select>
            <button
              disabled={busy || Number(settlementAmount) <= 0}
              onClick={saveCheckout}
            >
              Update settlement line
            </button>
            {settlementLines.map((line) => (
              <div key={line.id}>
                {line.lineType} · ₹{line.amount} · {line.direction} ·{' '}
                {line.approved ? 'Approved' : 'Pending'}
                {!line.approved && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      try {
                        await req(
                          `/checkouts/${checkoutId}/settlement/${line.id}/approve`,
                          { method: 'POST', body: '{}' },
                        );
                        setSettlementLines((x) =>
                          x.map((y) =>
                            y.id === line.id ? { ...y, approved: true } : y,
                          ),
                        );
                      } catch (e: unknown) {
                        setError(getErrorMessage(e));
                      }
                    }}
                  >
                    Approve line
                  </button>
                )}
              </div>
            ))}
            <button
              disabled={busy || settlementLines.some((line) => !line.approved)}
              onClick={async () => {
                try {
                  await req(`/checkouts/${checkoutId}/approve`, {
                    method: 'POST',
                    body: '{}',
                  });
                  setNotice(
                    'Checkout approved; allocation closed and bed released.',
                  );
                  setCheckoutId('');
                  await load();
                } catch (e: unknown) {
                  setError(getErrorMessage(e));
                }
              }}
            >
              Approve final checkout
            </button>
          </div>
        )}
      </fieldset>
    </section>
  );
}

function HostelFinanceDutyMaintenanceWorkspace({
  apiBase,
  organizationId,
  schoolId,
  token,
}: Props) {
  const [plans, setPlans] = useState<HostelFeePlan[]>([]),
    [invoices, setInvoices] = useState<HostelInvoice[]>([]),
    [duties, setDuties] = useState<HostelDuty[]>([]),
    [tickets, setTickets] = useState<HostelMaintenanceTicket[]>([]),
    [allocations, setAllocations] = useState<HostelAllocation[]>([]),
    [buildings, setBuildings] = useState<HostelBuilding[]>([]);
  const [planName, setPlanName] = useState('Hostel monthly fee'),
    [year, setYear] = useState('2026-27'),
    [amount, setAmount] = useState('0'),
    [allocationId, setAllocationId] = useState(''),
    [invoiceNumber, setInvoiceNumber] = useState(''),
    [staffUserId, setStaffUserId] = useState(''),
    [buildingId, setBuildingId] = useState(''),
    [shiftName, setShiftName] = useState('Night'),
    [startsAt, setStartsAt] = useState(''),
    [endsAt, setEndsAt] = useState(''),
    [ticketTitle, setTicketTitle] = useState(''),
    [ticketDescription, setTicketDescription] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const base = `${apiBase.replace(/\/$/, '')}/api/v1/${organizationId}/${schoolId}/hostel`;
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
    if (!r.ok) throw new Error(x.error || `HTTP ${r.status}`);
    return x.data;
  }
  async function load() {
    try {
      const [p, i, d, t, a, b] = await Promise.all([
        req('/fee-plans'),
        req('/invoices'),
        req('/duty-roster'),
        req('/maintenance'),
        req('/allocations'),
        req('/buildings'),
      ]);
      setPlans(p || []);
      setInvoices(i || []);
      setDuties(d || []);
      setTickets(t || []);
      setAllocations(a || []);
      setBuildings(b || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function createPlan() {
    try {
      await req('/fee-plans', {
        method: 'POST',
        body: JSON.stringify({
          name: planName,
          academicYear: year,
          amount: Number(amount),
          effectiveFrom: new Date().toISOString(),
          billingFrequency: 'MONTHLY',
        }),
      });
      setNotice('Fee plan created.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function invoice() {
    if (!allocationId || !invoiceNumber) return;
    try {
      const now = new Date(),
        end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      await req(`/allocations/${allocationId}/invoices`, {
        method: 'POST',
        body: JSON.stringify({
          invoiceNumber,
          periodStart: new Date(
            now.getFullYear(),
            now.getMonth(),
            1,
          ).toISOString(),
          periodEnd: end.toISOString(),
          dueAt: end.toISOString(),
          feePlanId: plans[0]?.id,
        }),
      });
      setNotice('Prorated hostel invoice issued.');
      setInvoiceNumber('');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function assignDuty() {
    try {
      await req('/duty-roster', {
        method: 'POST',
        body: JSON.stringify({
          buildingId,
          staffUserId,
          shiftName,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
        }),
      });
      setNotice('Duty shift assigned.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  async function createTicket() {
    try {
      await req('/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          title: ticketTitle,
          description: ticketDescription,
          priority: 'MEDIUM',
        }),
      });
      setTicketTitle('');
      setTicketDescription('');
      setNotice('Maintenance issue reported.');
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e));
    }
  }
  const panel: React.CSSProperties = {
    border: '1px solid #d5dbe3',
    borderRadius: 8,
    padding: 12,
    display: 'grid',
    gap: 8,
  };
  const field: React.CSSProperties = { padding: 8, maxWidth: 440 };
  return (
    <section style={{ display: 'grid', gap: 12, maxWidth: 1180 }}>
      <h2>Hostel Finance, Duty & Maintenance</h2>
      <p>
        Fee invoices use calendar-day proration; recorded payments are
        append-only ledger events. Staff shifts reject overlapping assignments.
        Maintenance closure requires evidence.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button onClick={load}>Refresh operations</button>
      <fieldset style={panel}>
        <legend>Fee plans</legend>
        <input
          style={field}
          value={planName}
          onChange={(e) => setPlanName(e.target.value)}
          placeholder="Fee plan name"
        />
        <input
          style={field}
          value={year}
          onChange={(e) => setYear(e.target.value)}
          placeholder="Academic year"
        />
        <input
          style={field}
          type="number"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (INR)"
        />
        <button
          onClick={createPlan}
          disabled={!planName.trim() || Number(amount) <= 0}
        >
          Create fee plan
        </button>
        {plans.map((p) => (
          <div key={p.id}>
            {p.name} · {p.academicYear} · ₹{p.amount}/{p.billingFrequency} ·{' '}
            {p.status}
          </div>
        ))}
      </fieldset>
      <fieldset style={panel}>
        <legend>Issue prorated invoice</legend>
        <select
          style={field}
          value={allocationId}
          onChange={(e) => setAllocationId(e.target.value)}
        >
          <option value="">Select allocation</option>
          {allocations.map((a) => (
            <option key={a.id} value={a.id}>
              {a.studentId} · {a.academicYear} · {a.status}
            </option>
          ))}
        </select>
        <input
          style={field}
          value={invoiceNumber}
          onChange={(e) => setInvoiceNumber(e.target.value)}
          placeholder="Unique invoice number"
        />
        <button
          onClick={invoice}
          disabled={!allocationId || !invoiceNumber || !plans.length}
        >
          Issue invoice
        </button>
        {invoices.map((i) => (
          <div key={i.id}>
            Invoice {i.invoiceNumber} · ₹{i.totalAmount} · Paid ₹{i.paidAmount}{' '}
            · {i.status}
          </div>
        ))}
      </fieldset>
      <fieldset style={panel}>
        <legend>Duty roster</legend>
        <select
          style={field}
          value={buildingId}
          onChange={(e) => setBuildingId(e.target.value)}
        >
          <option value="">Select building</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input
          style={field}
          value={staffUserId}
          onChange={(e) => setStaffUserId(e.target.value)}
          placeholder="Staff user ID"
        />
        <input
          style={field}
          value={shiftName}
          onChange={(e) => setShiftName(e.target.value)}
          placeholder="Shift name"
        />
        <label>
          Start{' '}
          <input
            style={field}
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </label>
        <label>
          End{' '}
          <input
            style={field}
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </label>
        <button
          onClick={assignDuty}
          disabled={!buildingId || !staffUserId || !startsAt || !endsAt}
        >
          Assign shift
        </button>
        {duties.map((d) => (
          <div key={d.id}>
            {d.shiftName} · {d.staffUserId} ·{' '}
            {new Date(d.startsAt).toLocaleString()} –{' '}
            {new Date(d.endsAt).toLocaleString()} · {d.status}
          </div>
        ))}
      </fieldset>
      <fieldset style={panel}>
        <legend>Maintenance</legend>
        <input
          style={field}
          value={ticketTitle}
          onChange={(e) => setTicketTitle(e.target.value)}
          placeholder="Issue title"
        />
        <textarea
          style={field}
          value={ticketDescription}
          onChange={(e) => setTicketDescription(e.target.value)}
          placeholder="Describe issue"
        />
        <button
          onClick={createTicket}
          disabled={!ticketTitle.trim() || ticketDescription.trim().length < 5}
        >
          Report issue
        </button>
        {tickets.map((t) => (
          <div key={t.id}>
            {t.title} · {t.priority} · {t.status}
            {t.closureEvidence ? ` · ${t.closureEvidence}` : ''}
          </div>
        ))}
      </fieldset>
    </section>
  );
}
