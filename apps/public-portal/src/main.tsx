import React, { useCallback, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './style.css';
import './design-system.css';

type TenantContext = {
  organization: { id: string; name: string; slug: string; timezone: string };
  schools?: { id: string; name: string; code: string }[];
  branding?: {
    brandName: string;
    primaryColor: string;
    secondaryColor: string;
    logoUrl?: string | null;
    faviconUrl?: string | null;
    supportEmail?: string | null;
    supportUrl?: string | null;
    loginMessage?: string | null;
  } | null;
};
type RequiredDocument = { code: string; label: string };
type ApplicantDocument = {
  id: string;
  documentType: string;
  createdAt: string;
  displayName: string;
  replacesDocumentId?: string | null;
  status?: string | null;
  securityStatus?: string | null;
};
type ApplicantCorrectionRequest = {
  id: string;
  createdAt: string;
  noteText: string;
  responseStatus?: string | null;
  followUpToId?: string | null;
  applicantResponse?: string | null;
  applicantRespondedAt?: string | null;
  resolvedAt?: string | null;
};
type ApplicantNotification = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  readAt?: string | null;
};
type ApplicantAccountApplication = {
  applicationNumber: string;
  childFirstName: string;
  childMiddleName?: string | null;
  childLastName?: string | null;
  status: string;
  academicYearId: string;
  gradeLevelId: string;
  updatedAt: string;
};
type IntakeField = { label: string; required: boolean };
type IntakeMetadata = {
  version: string;
  enquiry?: { fields: IntakeField[] };
  application?: { fields: IntakeField[] };
};
type Mode = 'enquiry' | 'application' | 'tracking';
const initialApp = {
  academicYearId: '',
  gradeLevelId: '',
  boardCode: '',
  childFirstName: '',
  childMiddleName: '',
  childLastName: '',
  dateOfBirth: '',
  gender: '',
  guardianName: '',
  guardianRelationship: '',
  guardianEmail: '',
  guardianPhone: '',
};
type ApplicationForm = typeof initialApp;
type ApplicantTrackingResult = {
  applicationNumber: string;
  status: string;
  submittedAt?: string | null;
  updatedAt: string;
  academicYearId?: string | null;
  gradeLevelId?: string | null;
  boardCode?: string | null;
  childFirstName?: string | null;
  childMiddleName?: string | null;
  childLastName?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  guardianName?: string | null;
  guardianRelationship?: string | null;
  guardianEmail?: string | null;
  guardianPhone?: string | null;
  guardianEmailVerifiedAt?: string | null;
  reviewNotes?: string | null;
};
function ApplicantDocuments({
  organizationId,
  schoolId,
  trackingToken,
}: {
  organizationId: string;
  schoolId: string;
  trackingToken: string;
}) {
  const [items, setItems] = useState<ApplicantDocument[]>([]),
    [required, setRequired] = useState<RequiredDocument[]>([]),
    [docType, setDocType] = useState(''),
    [replacementId, setReplacementId] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState('');
  const base = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/status/${encodeURIComponent(trackingToken)}/documents`;
  const refresh = useCallback(async () => {
    const r = await fetch(base);
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || 'Could not load document checklist');
    setItems(b.data.documents || []);
    setRequired(b.data.requiredDocuments || []);
    setDocType(
      (current) => current || b.data.requiredDocuments?.[0]?.code || '',
    );
  }, [base]);
  useEffect(() => {
    refresh().catch((e) =>
      setMsg(e instanceof Error ? e.message : 'Failed to load checklist'),
    );
  }, [refresh]);
  async function uploadFile() {
    if (!file || !docType) {
      setMsg('Choose a checklist document type and a file first.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const request = await fetch(`${base}/upload`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          documentType: docType,
          displayName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          replacesDocumentId: replacementId || undefined,
        }),
      });
      const b = await request.json();
      if (!request.ok)
        throw new Error(b.error || 'Upload authorization failed');
      const post = b.data.upload;
      const form = new FormData();
      Object.entries(post.fields).forEach(([k, v]) =>
        form.append(k, String(v)),
      );
      form.append('file', file);
      const put = await fetch(post.url, { method: 'POST', body: form });
      if (!put.ok) throw new Error('File upload to private storage failed');
      const complete = await fetch(b.data.completionPath, { method: 'POST' });
      const c = await complete.json();
      if (!complete.ok) throw new Error(c.error || 'Upload completion failed');
      setMsg(
        'Uploaded. The file is quarantined and awaiting security scanning.',
      );
      setFile(null);
      setReplacementId('');
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="docs-panel">
      <h3>Required documents</h3>
      {required.length === 0 && (
        <p>No checklist is configured for this application yet.</p>
      )}
      <ul className="doc-list">
        {required.map((d) => (
          <li key={d.code}>
            <strong>{d.label}</strong>
            <span>
              {(() => {
                const latest = [...items]
                  .filter((x) => x.documentType === d.code)
                  .sort(
                    (a, b) =>
                      new Date(b.createdAt).getTime() -
                      new Date(a.createdAt).getTime(),
                  )[0];
                if (!latest) return 'Not uploaded';
                if (
                  latest.status === 'VERIFIED' &&
                  latest.securityStatus === 'CLEAN'
                )
                  return 'Verified · complete';
                if (latest.status === 'REJECTED')
                  return 'Rejected · replacement needed';
                if (latest.securityStatus === 'PENDING_UPLOAD')
                  return 'Upload pending';
                if (latest.securityStatus === 'QUARANTINED')
                  return 'Security scan in progress';
                if (latest.securityStatus === 'CLEAN')
                  return 'Scan cleared · school review pending';
                return `${latest.status || 'Received'} · ${latest.securityStatus || 'Security status unknown'}`;
              })()}
            </span>
          </li>
        ))}
      </ul>
      {required.length > 0 && (
        <p className="hint">
          Checklist progress:{' '}
          {
            required.filter((d) =>
              items.some(
                (x) =>
                  x.documentType === d.code &&
                  x.status === 'VERIFIED' &&
                  x.securityStatus === 'CLEAN',
              ),
            ).length
          }{' '}
          of {required.length} required documents verified. Only verified,
          scan-cleared documents count as complete.
        </p>
      )}
      <h4>Document upload & replacement timeline</h4>
      {items.length === 0 ? (
        <p className="hint">No documents have been uploaded yet.</p>
      ) : (
        <div className="applicant-document-timeline">
          {[...items]
            .sort(
              (a, b) =>
                new Date(a.createdAt).getTime() -
                new Date(b.createdAt).getTime(),
            )
            .map((x) => {
              const parent = items.find(
                (p) => p.id === x.replacesDocumentId,
              );
              let version = 1,
                cur = x;
              const seen = new Set([x.id]);
              while (true) {
                const next = items.find(
                  (candidate) => candidate.replacesDocumentId === cur.id,
                );
                if (!next || seen.has(next.id)) break;
                seen.add(next.id);
                version++;
                cur = next;
              }
              return (
                <article
                  className="applicant-document-timeline-item"
                  key={x.id}
                >
                  <div className="applicant-document-timeline-head">
                    <strong>{x.displayName}</strong>
                    <span className="document-version">v{version}</span>
                  </div>
                  <div className="applicant-document-meta">
                    {x.documentType} · Uploaded{' '}
                    {x.createdAt
                      ? new Date(x.createdAt).toLocaleString()
                      : 'date unavailable'}
                  </div>
                  {parent && (
                    <p className="document-replacement-link">
                      Replacement for: {parent.displayName}
                    </p>
                  )}
                  <div className="applicant-document-states">
                    <span className="document-state">
                      Review: {x.status || 'Unknown'}
                    </span>
                    <span className="document-state">
                      Security scan: {x.securityStatus || 'Unknown'}
                    </span>
                  </div>
                  {x.status === 'REJECTED' && (
                    <p className="document-next-step">
                      This document was rejected. You can upload a replacement
                      using the replacement selector below.
                    </p>
                  )}
                  {x.status === 'VERIFIED' && x.securityStatus === 'CLEAN' && (
                    <p className="document-next-step">
                      Verified and cleared by the school's document process.
                    </p>
                  )}
                </article>
              );
            })}
        </div>
      )}
      {required.length > 0 && (
        <div className="upload-box">
          <label>
            Document type
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            >
              {required.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            File (PDF, JPEG, PNG; max 25 MB)
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
          <label>
            Replace rejected document (optional)
            <select
              value={replacementId}
              onChange={(e) => setReplacementId(e.target.value)}
            >
              <option value="">New upload</option>
              {items
                .filter(
                  (x) =>
                    x.documentType === docType && x.status === 'REJECTED',
                )
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.displayName} · rejected{' '}
                    {new Date(x.createdAt).toLocaleDateString()}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="submit"
            disabled={busy || !file}
            onClick={uploadFile}
          >
            {busy ? 'Uploading…' : 'Upload document'}
          </button>
        </div>
      )}
      <p className="hint">
        Uploads are stored privately and remain unavailable until security
        scanning and school review are complete.
      </p>
      {msg && (
        <div className="message" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
function ApplicantCorrectionRequests({
  organizationId,
  schoolId,
  trackingToken,
}: {
  organizationId: string;
  schoolId: string;
  trackingToken: string;
}) {
  const [items, setItems] = useState<ApplicantCorrectionRequest[]>([]),
    [msg, setMsg] = useState(''),
    [responses, setResponses] = useState<Record<string, string>>({}),
    [busyId, setBusyId] = useState('');
  const base = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/status/${encodeURIComponent(trackingToken)}/requests`;
  const load = useCallback(async () => {
    const r = await fetch(base);
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || 'Could not load school requests');
    setItems(b.data.requests || []);
  }, [base]);
  useEffect(() => {
    let active = true;
    load().catch((e) => {
      if (active)
        setMsg(e instanceof Error ? e.message : 'Could not load requests');
    });
    return () => {
      active = false;
    };
  }, [load]);
  async function respond(id: string) {
    const response = (responses[id] || '').trim();
    if (response.length < 3) {
      setMsg('Please enter at least 3 characters.');
      return;
    }
    setBusyId(id);
    setMsg('');
    try {
      const r = await fetch(`${base}/${encodeURIComponent(id)}/respond`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ response }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Could not submit response');
      setMsg('Response submitted to the school.');
      setResponses((v) => ({ ...v, [id]: '' }));
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Response failed');
    } finally {
      setBusyId('');
    }
  }
  const chronological = [...items].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const requestById = new Map(items.map((x) => [x.id, x]));
  return (
    <div className="docs-panel applicant-correction-requests">
      <h3>School requests / corrections</h3>
      <p className="hint">
        Follow-up requests are shown in chronological order so you can see the
        conversation history.
      </p>
      {chronological.length === 0 ? (
        <p className="hint">
          No information requests from the school are available.
        </p>
      ) : (
        <div className="correction-timeline">
          {chronological.map((item, i) => (
            <article
              className="correction-request timeline-entry"
              key={item.id || `${item.createdAt}-${i}`}
            >
              <div className="timeline-entry-heading">
                <span className="timeline-kind">
                  {item.followUpToId ? 'Follow-up request' : 'Original request'}
                </span>
                <span
                  className={`request-state state-${String(item.responseStatus || 'OPEN').toLowerCase()}`}
                >
                  {item.responseStatus || 'OPEN'}
                </span>
              </div>
              {item.followUpToId && (
                <p className="timeline-parent">
                  Follow-up to:{' '}
                  {requestById.get(item.followUpToId)?.noteText ||
                    'a previous school request'}
                </p>
              )}
              <strong>Requested information</strong>
              <p>{item.noteText}</p>
              <small>
                School sent · {new Date(item.createdAt).toLocaleString()}
              </small>
              {item.applicantResponse && (
                <div className="timeline-response">
                  <strong>Your response</strong>
                  <p>{item.applicantResponse}</p>
                  <small>
                    Responded ·{' '}
                    {item.applicantRespondedAt
                      ? new Date(item.applicantRespondedAt).toLocaleString()
                      : 'Timestamp unavailable'}
                  </small>
                </div>
              )}
              {item.responseStatus === 'OPEN' && (
                <div className="form-grid">
                  <label>
                    Response to school
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={responses[item.id] || ''}
                      onChange={(e) =>
                        setResponses((v) => ({
                          ...v,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="Provide the requested details or clarification…"
                    />
                  </label>
                  <button
                    type="button"
                    className="submit"
                    disabled={
                      busyId === item.id ||
                      (responses[item.id] || '').trim().length < 3
                    }
                    onClick={() => respond(item.id)}
                  >
                    {busyId === item.id ? 'Submitting…' : 'Submit response'}
                  </button>
                </div>
              )}
              {item.responseStatus === 'RESOLVED' && (
                <p className="timeline-closed">
                  This request has been resolved by the school
                  {item.resolvedAt
                    ? ` · ${new Date(item.resolvedAt).toLocaleString()}`
                    : ''}
                  .
                </p>
              )}
            </article>
          ))}
        </div>
      )}
      {msg && (
        <p className="message" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

function ApplicantNotifications({
  organizationId,
  schoolId,
  trackingToken,
}: {
  organizationId: string;
  schoolId: string;
  trackingToken: string;
}) {
  const [items, setItems] = useState<ApplicantNotification[]>([]),
    [unread, setUnread] = useState(0),
    [msg, setMsg] = useState(''),
    [busyId, setBusyId] = useState('');
  const base = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/status/${encodeURIComponent(trackingToken)}/notifications`;
  const load = useCallback(async () => {
    const r = await fetch(base);
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || 'Could not load notifications');
    setItems(b.data || []);
    setUnread(Number(b.unreadCount || 0));
  }, [base]);
  useEffect(() => {
    let active = true;
    load().catch((e) => {
      if (active)
        setMsg(e instanceof Error ? e.message : 'Could not load notifications');
    });
    return () => {
      active = false;
    };
  }, [load]);
  async function markRead(id: string) {
    setBusyId(id);
    setMsg('');
    try {
      const r = await fetch(`${base}/${encodeURIComponent(id)}/read`, {
        method: 'POST',
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Unable to mark read');
      await load();
    } catch (e) {
      setMsg(
        e instanceof Error ? e.message : 'Unable to mark notification read',
      );
    } finally {
      setBusyId('');
    }
  }
  return (
    <section className="docs-panel applicant-notifications">
      <h3>
        Admissions inbox{' '}
        {unread > 0 && <span className="inbox-unread">{unread} unread</span>}
      </h3>
      {items.length === 0 ? (
        <p className="hint">No admissions updates yet.</p>
      ) : (
        <div className="applicant-inbox-list">
          {items.map((n) => (
            <article
              className={`applicant-inbox-item ${n.readAt ? 'is-read' : 'is-unread'}`}
              key={n.id}
            >
              <div className="applicant-inbox-heading">
                <strong>{n.title}</strong>
                <span>{n.readAt ? 'Read' : 'Unread'}</span>
              </div>
              <p>{n.body}</p>
              <small>{new Date(n.createdAt).toLocaleString()}</small>
              {!n.readAt && (
                <button
                  type="button"
                  className="submit inbox-mark-read"
                  disabled={busyId === n.id}
                  onClick={() => markRead(n.id)}
                >
                  {busyId === n.id ? 'Updating…' : 'Mark as read'}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      {msg && (
        <p className="message" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

function ApplicantContactVerification({
  organizationId,
  schoolId,
  trackingToken,
}: {
  organizationId: string;
  schoolId: string;
  trackingToken: string;
}) {
  const channel = 'EMAIL' as const;
  const [challengeId, setChallengeId] = useState(''),
    [code, setCode] = useState(''),
    [verified, setVerified] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(
      () => setCooldown((v) => Math.max(0, v - 1)),
      1000,
    );
    return () => window.clearTimeout(t);
  }, [cooldown]);
  const base = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/status/${encodeURIComponent(trackingToken)}/contact-verification`;
  async function requestCode() {
    setBusy(true);
    setMessage('');
    setVerified(false);
    try {
      const r = await fetch(`${base}/request`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel }),
      });
      const b = await r.json();
      if (!r.ok)
        throw new Error(b.error || 'Could not request verification code');
      setChallengeId(b.data.challengeId);
      setCode('');
      setCooldown(Number(b.data.expiresInSeconds || 600) > 0 ? 60 : 0);
      setMessage(
        b.data.message ||
          'Verification code requested. Check your contact channel.',
      );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Verification request failed',
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    if (!challengeId || !/^\d{6}$/.test(code)) {
      setMessage('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(`${base}/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ challengeId, channel, code }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Verification failed');
      setVerified(true);
      setMessage(`${channel} verified successfully.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="docs-panel contact-verify">
      <h3>Guardian contact verification</h3>
      <p className="hint">
        Email verification is available when required by the school and
        configured. SMS/phone OTP is temporarily disabled; phone verification
        will not block application submission.
      </p>
      <label>
        Verification channel
        <select value={channel} disabled={verified}>
          <option value="EMAIL">Email</option>
        </select>
      </label>
      <button
        type="button"
        className="submit"
        disabled={busy || cooldown > 0 || verified}
        onClick={requestCode}
      >
        {busy
          ? 'Please wait…'
          : cooldown > 0
            ? `Resend available in ${cooldown}s`
            : challengeId
              ? 'Resend code'
              : 'Send verification code'}
      </button>
      {challengeId && !verified && (
        <div className="form-grid">
          <label>
            6-digit code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="000000"
            />
          </label>
          <button
            type="button"
            className="submit"
            disabled={busy || code.length !== 6}
            onClick={verify}
          >
            Verify contact
          </button>
        </div>
      )}
      {verified && (
        <div className="status">
          <span />
          Verified for this application session
        </div>
      )}
      {message && (
        <div className="message" role="status">
          {message}
        </div>
      )}
    </div>
  );
}

function ApplicantAccountDashboard({
  organizationId,
  schoolId,
}: {
  organizationId: string;
  schoolId: string;
}) {
  const [email, setEmail] = useState(''),
    [challengeId, setChallengeId] = useState(''),
    [code, setCode] = useState(''),
    [token, setToken] = useState(''),
    [apps, setApps] = useState<ApplicantAccountApplication[]>([]),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false);
  const base = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/applicant-account`;
  async function requestCode() {
    if (!organizationId.trim() || !schoolId.trim()) {
      setMsg(
        "Enter your organization's ID and school ID before requesting a verification code.",
      );
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${base}/request-code`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Could not request code');
      setChallengeId(b.data.challengeId);
      setMsg(b.data.message || 'Code requested');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${base}/verify-code`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ challengeId, code }),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Verification failed');
      setToken(b.data.accessToken);
      setMsg('Email verified. Loading your applications…');
      await load(b.data.accessToken);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  }
  async function load(access = token) {
    if (!access) return;
    const r = await fetch(`${base}/applications`, {
      headers: { authorization: `Bearer ${access}` },
    });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || 'Dashboard unavailable');
    setApps(b.data.applications || []);
    setMsg(
      'Account dashboard loaded. Your verified email matches the applications listed below.',
    );
  }
  return (
    <section className="applicant-account-panel">
      <h2>Applicant account · My applications</h2>
      <p className="hint">
        Verify your guardian email to discover admission applications linked to
        that email for this school. Verification is required; codes expire after
        10 minutes.
      </p>
      <div className="form-grid">
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Guardian email used on applications"
          />
        </label>
        <button
          type="button"
          className="submit"
          disabled={busy || !email.trim()}
          onClick={requestCode}
        >
          {busy ? 'Please wait…' : 'Send verification code'}
        </button>
        {challengeId && (
          <>
            <label>
              6-digit code
              <input
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
              />
            </label>
            <button
              type="button"
              className="submit"
              disabled={busy || code.length !== 6}
              onClick={verify}
            >
              Verify & view applications
            </button>
          </>
        )}
      </div>
      {token && (
        <button
          type="button"
          onClick={() => load().catch((e) => setMsg(e.message))}
          disabled={busy}
        >
          Refresh applications
        </button>
      )}
      {token && (
        <div className="applicant-account-list">
          {apps.length === 0 ? (
            <p>No applications found for this verified email at this school.</p>
          ) : (
            apps.map((a) => (
              <article className="tracking-card" key={a.applicationNumber}>
                <h3>
                  {a.childFirstName} {a.childMiddleName || ''}{' '}
                  {a.childLastName || ''}
                </h3>
                <p>
                  <strong>Application:</strong> {a.applicationNumber}
                </p>
                <p>
                  <strong>Status:</strong> {a.status}
                </p>
                <p>
                  <strong>Academic year / Grade IDs:</strong> {a.academicYearId}{' '}
                  / {a.gradeLevelId}
                </p>
                <p>
                  <strong>Last updated:</strong>{' '}
                  {new Date(a.updatedAt).toLocaleString()}
                </p>
              </article>
            ))
          )}
        </div>
      )}
      {msg && (
        <p className="message" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

function App() {
  const [tenant, setTenant] = useState<TenantContext | null>(null),
    [schools, setSchools] = useState<
      { id: string; name: string; code: string }[]
    >([]),
    [status, setStatus] = useState('Resolving this custom domain…');
  const [mode, setMode] = useState<Mode>('enquiry'),
    [organizationId, setOrganizationId] = useState(''),
    [schoolId, setSchoolId] = useState('');
  const [enquiry, setEnquiry] = useState({
    childFirstName: '',
    childLastName: '',
    guardianName: '',
    guardianEmail: '',
    guardianPhone: '',
    desiredAcademicYearId: '',
    desiredGradeLevelId: '',
    notes: '',
  });
  const [app, setApp] = useState(initialApp),
    [trackingToken, setTrackingToken] = useState(''),
    [trackingResult, setTrackingResult] =
      useState<ApplicantTrackingResult | null>(null),
    [submitBusy, setSubmitBusy] = useState(false),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const [intakeMeta, setIntakeMeta] = useState<IntakeMetadata | null>(null);
  useEffect(() => {
    if (!organizationId || !schoolId) {
      setIntakeMeta(null);
      return;
    }
    let active = true;
    fetch(
      `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/intake-form`,
    )
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw new Error(b.error || 'Intake metadata unavailable');
        return b.data;
      })
      .then((data) => {
        if (active) setIntakeMeta(data);
      })
      .catch(() => {
        if (active) setIntakeMeta(null);
      });
    return () => {
      active = false;
    };
  }, [organizationId, schoolId]);
  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/tenant-context')
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok)
          throw new Error(body.error || 'No tenant is mapped to this domain');
        const context = body.data as TenantContext | undefined;
        if (!context?.organization?.id)
          throw new Error(
            'Portal configuration is incomplete. Enter your organization and school IDs below.',
          );
        return context;
      })
      .then((data) => {
        if (!active) return;
        setTenant(data);
        setOrganizationId(data.organization.id);
        setSchools(data.schools || []);
        if (data.schools?.length) setSchoolId(data.schools[0].id);
        setStatus('');
        const b = data.branding;
        if (b) {
          document.documentElement.style.setProperty(
            '--tenant-primary',
            b.primaryColor,
          );
          document.documentElement.style.setProperty(
            '--tenant-secondary',
            b.secondaryColor,
          );
          document.title = b.brandName || data.organization.name;
          if (b.faviconUrl) {
            const link =
              document.querySelector<HTMLLinkElement>('link[rel="icon"]') ||
              document.createElement('link');
            link.rel = 'icon';
            link.href = b.faviconUrl;
            document.head.appendChild(link);
          }
        }
      })
      .catch((e) => {
        if (active)
          setStatus(
            e instanceof Error ? e.message : 'Tenant could not be resolved',
          );
      });
    return () => {
      active = false;
    };
  }, []);
  const apiBase = () =>
    `/api/v1/public/${encodeURIComponent(organizationId.trim())}/${encodeURIComponent(schoolId.trim())}/admissions`;
  async function submit(body: object, path: string) {
    if (!organizationId.trim() || !schoolId.trim()) {
      setMessage(
        'Enter the organization and school IDs supplied by the school.',
      );
      return;
    }
    setBusy(true);
    setMessage('');
    setTrackingResult(null);
    try {
      const r = await fetch(`${apiBase()}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Request failed');
      if (path === '/applications') {
        setMessage(
          `Application draft created: ${data.data.applicationNumber}. Save your tracking token securely.`,
        );
        setTrackingToken(data.data.trackingToken);
      } else setMessage(data.data.message || 'Submitted successfully.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not submit');
    } finally {
      setBusy(false);
    }
  }
  async function submitApplication() {
    if (!organizationId.trim() || !schoolId.trim() || !trackingToken.trim()) {
      setMessage('Enter organization ID, school ID, and tracking token.');
      return;
    }
    setSubmitBusy(true);
    setMessage('');
    try {
      const url = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/status/${encodeURIComponent(trackingToken.trim())}/submit`;
      const r = await fetch(url, { method: 'POST' });
      const b = await r.json();
      if (!r.ok) {
        const missing =
          Array.isArray(b.missingDocuments) && b.missingDocuments.length
            ? ` Missing required documents: ${b.missingDocuments.join(', ')}.`
            : '';
        throw new Error((b.error || 'Submission failed') + missing);
      }
      setTrackingResult(b.data);
      setMessage(b.data.message || 'Application submitted.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      setSubmitBusy(false);
    }
  }
  async function checkStatus() {
    if (!organizationId.trim() || !schoolId.trim() || !trackingToken.trim()) {
      setMessage('Enter organization ID, school ID, and tracking token.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch(
        `${apiBase()}/status/${encodeURIComponent(trackingToken.trim())}`,
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Status lookup failed');
      setTrackingResult(data.data);
      if (['DRAFT', 'DOCUMENTS_PENDING'].includes(data.data.status))
        setApp({
          academicYearId: data.data.academicYearId || '',
          gradeLevelId: data.data.gradeLevelId || '',
          boardCode: data.data.boardCode || '',
          childFirstName: data.data.childFirstName || '',
          childMiddleName: data.data.childMiddleName || '',
          childLastName: data.data.childLastName || '',
          dateOfBirth: data.data.dateOfBirth
            ? String(data.data.dateOfBirth).slice(0, 10)
            : '',
          gender: data.data.gender || '',
          guardianName: data.data.guardianName || '',
          guardianRelationship: data.data.guardianRelationship || '',
          guardianEmail: data.data.guardianEmail || '',
          guardianPhone: data.data.guardianPhone || '',
        });
    } catch (e) {
      setTrackingResult(null);
      setMessage(e instanceof Error ? e.message : 'Status lookup failed');
    } finally {
      setBusy(false);
    }
  }
  async function saveDraft() {
    if (!organizationId.trim() || !schoolId.trim() || !trackingToken.trim()) {
      setMessage('Enter organization ID, school ID, and tracking token.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const url = `/api/v1/public/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/admissions/applications/${encodeURIComponent(trackingToken.trim())}/draft`;
      const payload = { ...app, dateOfBirth: app.dateOfBirth || undefined };
      const r = await fetch(url, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Draft save failed');
      setTrackingResult((previous: Record<string, unknown> | null) => ({
        ...previous,
        ...b.data,
        updatedAt: new Date().toISOString(),
      }));
      setMessage('Draft saved successfully.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Draft save failed');
    } finally {
      setBusy(false);
    }
  }
  const brand = tenant?.branding;
  const field = (
    label: string,
    key: keyof ApplicationForm,
    required = true,
    type = 'text',
    placeholder = '',
  ) => (
    <label>
      {label}
      <input
        type={type}
        required={required}
        placeholder={placeholder}
        value={app[key]}
        onChange={(e) => setApp((v) => ({ ...v, [key]: e.target.value }))}
      />
    </label>
  );
  return (
    <main className="shell">
      <section
        className="panel"
        style={{
          borderTop: `5px solid ${brand?.primaryColor || 'var(--tenant-primary)'}`,
          background: brand?.secondaryColor || 'white',
        }}
      >
        {brand?.logoUrl && (
          <img
            src={brand.logoUrl}
            alt={`${brand.brandName} logo`}
            className="brand-logo"
          />
        )}
        <div className="eyebrow">SCHOOL MANAGEMENT SAAS</div>
        <h1>
          {brand?.brandName || tenant?.organization.name || 'School Admissions'}
        </h1>
        <p>
          {brand?.loginMessage ||
            'Welcome. Submit an admission enquiry or application, or check the status of an existing application.'}
        </p>
        {tenant && (
          <div className="status">
            <span />
            Portal connected · {tenant.organization.name}
          </div>
        )}
        {!tenant && (
          <div className="tenant-message" role="status">
            <strong>School portal not linked to this address yet</strong>
            <span>{status}</span>
            <small>
              Enter the organization and school IDs provided by the school to
              continue.
            </small>
          </div>
        )}
        <div className="context-grid">
          {!tenant && (
            <label>
              Organization ID
              <input
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="Organization ID"
              />
            </label>
          )}
          {schools.length > 0 ? (
            <label>
              School
              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              School ID
              <input
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                placeholder="School ID"
              />
            </label>
          )}
        </div>
        <ApplicantAccountDashboard
          organizationId={organizationId}
          schoolId={schoolId}
        />
        <nav className="tabs" aria-label="Admissions actions">
          <button
            className={mode === 'enquiry' ? 'active' : ''}
            onClick={() => {
              setMode('enquiry');
              setMessage('');
            }}
          >
            Enquiry
          </button>
          <button
            className={mode === 'application' ? 'active' : ''}
            onClick={() => {
              setMode('application');
              setMessage('');
            }}
          >
            Application
          </button>
          <button
            className={mode === 'tracking' ? 'active' : ''}
            onClick={() => {
              setMode('tracking');
              setMessage('');
            }}
          >
            Track
          </button>
        </nav>
        {mode === 'enquiry' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(enquiry, '/enquiries');
            }}
          >
            <h2>Admission enquiry</h2>
            {intakeMeta?.enquiry?.fields && (
              <p className="hint">
                Intake form contract v{intakeMeta.version}: required fields —{' '}
                {intakeMeta.enquiry.fields
                  .filter((f) => f.required)
                  .map((f) => f.label)
                  .join(', ')}
                . Optional fields —{' '}
                {intakeMeta.enquiry.fields
                  .filter((f) => !f.required)
                  .map((f) => f.label)
                  .join(', ')}
                .
              </p>
            )}
            <div className="form-grid">
              <label>
                Child first name
                <input
                  required
                  value={enquiry.childFirstName}
                  onChange={(e) =>
                    setEnquiry((v) => ({
                      ...v,
                      childFirstName: e.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Child last name
                <input
                  value={enquiry.childLastName}
                  onChange={(e) =>
                    setEnquiry((v) => ({ ...v, childLastName: e.target.value }))
                  }
                />
              </label>
              <label>
                Guardian name
                <input
                  required
                  value={enquiry.guardianName}
                  onChange={(e) =>
                    setEnquiry((v) => ({ ...v, guardianName: e.target.value }))
                  }
                />
              </label>
              <label>
                Guardian phone
                <input
                  required
                  value={enquiry.guardianPhone}
                  onChange={(e) =>
                    setEnquiry((v) => ({ ...v, guardianPhone: e.target.value }))
                  }
                />
              </label>
              <label>
                Guardian email
                <input
                  type="email"
                  value={enquiry.guardianEmail}
                  onChange={(e) =>
                    setEnquiry((v) => ({ ...v, guardianEmail: e.target.value }))
                  }
                />
              </label>
              <label>
                Desired grade ID
                <input
                  value={enquiry.desiredGradeLevelId}
                  onChange={(e) =>
                    setEnquiry((v) => ({
                      ...v,
                      desiredGradeLevelId: e.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <label>
              Message
              <textarea
                value={enquiry.notes}
                onChange={(e) =>
                  setEnquiry((v) => ({ ...v, notes: e.target.value }))
                }
              />
            </label>
            <button className="submit" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit enquiry'}
            </button>
          </form>
        )}
        {mode === 'application' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(
                {
                  ...app,
                  academicYearId: app.academicYearId,
                  gradeLevelId: app.gradeLevelId,
                  dateOfBirth: app.dateOfBirth || undefined,
                },
                '/applications',
              );
            }}
          >
            <h2>Application draft</h2>
            {intakeMeta?.application?.fields && (
              <p className="hint">
                Intake form contract v{intakeMeta.version}: required fields —{' '}
                {intakeMeta.application.fields
                  .filter((f) => f.required)
                  .map((f) => f.label)
                  .join(', ')}
                . Optional fields —{' '}
                {intakeMeta.application.fields
                  .filter((f) => !f.required)
                  .map((f) => f.label)
                  .join(', ')}
                .
              </p>
            )}
            <p className="hint">
              Fields marked required must be provided. This creates a draft;
              final submission and document upload are handled in a later portal
              workflow.
            </p>
            <div className="form-grid">
              <label>
                Academic year ID
                <input
                  required
                  value={app.academicYearId}
                  onChange={(e) =>
                    setApp((v) => ({ ...v, academicYearId: e.target.value }))
                  }
                />
              </label>
              <label>
                Grade level ID
                <input
                  required
                  value={app.gradeLevelId}
                  onChange={(e) =>
                    setApp((v) => ({ ...v, gradeLevelId: e.target.value }))
                  }
                />
              </label>
              <label>
                Board code
                <input
                  value={app.boardCode}
                  onChange={(e) =>
                    setApp((v) => ({ ...v, boardCode: e.target.value }))
                  }
                />
              </label>
              {field('Child first name', 'childFirstName')}{' '}
              {field('Child middle name', 'childMiddleName', false)}{' '}
              {field('Child last name', 'childLastName', false)}{' '}
              {field('Date of birth', 'dateOfBirth', false, 'date')}{' '}
              {field('Gender', 'gender', false)}{' '}
              {field('Guardian name', 'guardianName')}{' '}
              {field('Relationship', 'guardianRelationship', false)}{' '}
              {field('Guardian email', 'guardianEmail', false, 'email')}{' '}
              {field('Guardian phone', 'guardianPhone')}
            </div>
            <button className="submit" disabled={busy}>
              {busy ? 'Submitting…' : 'Create application draft'}
            </button>
          </form>
        )}
        {mode === 'tracking' && (
          <section>
            <h2>Application status</h2>
            <label>
              Tracking token
              <input
                value={trackingToken}
                onChange={(e) => setTrackingToken(e.target.value)}
                placeholder="Paste your tracking token"
              />
            </label>
            <button className="submit" disabled={busy} onClick={checkStatus}>
              {busy ? 'Checking…' : 'Check status'}
            </button>
            {trackingToken.trim() &&
              organizationId.trim() &&
              schoolId.trim() && (
                <ApplicantDocuments
                  organizationId={organizationId}
                  schoolId={schoolId}
                  trackingToken={trackingToken.trim()}
                />
              )}
            {trackingToken.trim() &&
              organizationId.trim() &&
              schoolId.trim() && (
                <ApplicantCorrectionRequests
                  organizationId={organizationId}
                  schoolId={schoolId}
                  trackingToken={trackingToken.trim()}
                />
              )}
            {trackingToken.trim() &&
              organizationId.trim() &&
              schoolId.trim() && (
                <ApplicantNotifications
                  organizationId={organizationId}
                  schoolId={schoolId}
                  trackingToken={trackingToken.trim()}
                />
              )}
            {trackingToken.trim() &&
              organizationId.trim() &&
              schoolId.trim() && (
                <ApplicantContactVerification
                  organizationId={organizationId}
                  schoolId={schoolId}
                  trackingToken={trackingToken.trim()}
                />
              )}
            {trackingToken.trim() && (
              <button
                className="submit"
                disabled={submitBusy}
                onClick={submitApplication}
              >
                {submitBusy ? 'Submitting…' : 'Submit application for review'}
              </button>
            )}
            {trackingResult && (
              <div className="tracking-card">
                <h3>Application {trackingResult.applicationNumber}</h3>
                <p>
                  <strong>Status:</strong> {trackingResult.status}
                </p>
                <p>
                  <strong>Submitted:</strong>{' '}
                  {trackingResult.submittedAt
                    ? new Date(trackingResult.submittedAt).toLocaleString()
                    : 'Not submitted yet'}
                </p>
                <p>
                  <strong>Last updated:</strong>{' '}
                  {new Date(trackingResult.updatedAt).toLocaleString()}
                </p>
                {(trackingResult.status === 'DRAFT' ||
                  trackingResult.status === 'DOCUMENTS_PENDING') && (
                  <div className="draft-edit">
                    <h3>
                      {trackingResult.status === 'DOCUMENTS_PENDING'
                        ? 'Provide requested corrections'
                        : 'Resume and edit your draft'}
                    </h3>
                    <p className="hint">
                      {trackingResult.status === 'DOCUMENTS_PENDING'
                        ? 'Update the requested details and save corrections. Your application remains Documents Pending until the school reviews it.'
                        : 'Update your application details and save changes. Only drafts can be edited.'}
                    </p>
                    <div className="form-grid">
                      <label>
                        Academic year ID
                        <input
                          required
                          value={app.academicYearId}
                          onChange={(e) =>
                            setApp((v) => ({
                              ...v,
                              academicYearId: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label>
                        Grade level ID
                        <input
                          required
                          value={app.gradeLevelId}
                          onChange={(e) =>
                            setApp((v) => ({
                              ...v,
                              gradeLevelId: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <label>
                        Board code
                        <input
                          value={app.boardCode}
                          onChange={(e) =>
                            setApp((v) => ({ ...v, boardCode: e.target.value }))
                          }
                        />
                      </label>
                      {field('Child first name', 'childFirstName')}{' '}
                      {field('Child middle name', 'childMiddleName', false)}{' '}
                      {field('Child last name', 'childLastName', false)}{' '}
                      {field('Date of birth', 'dateOfBirth', false, 'date')}{' '}
                      {field('Gender', 'gender', false)}{' '}
                      {field('Guardian name', 'guardianName')}{' '}
                      {field('Relationship', 'guardianRelationship', false)}{' '}
                      {field('Guardian email', 'guardianEmail', false, 'email')}{' '}
                      {field('Guardian phone', 'guardianPhone')}
                    </div>
                    <button
                      type="button"
                      className="submit"
                      disabled={busy}
                      onClick={saveDraft}
                    >
                      {busy
                        ? 'Saving…'
                        : trackingResult.status === 'DOCUMENTS_PENDING'
                          ? 'Save corrections'
                          : 'Save draft changes'}
                    </button>
                  </div>
                )}
                <div className="verification-status">
                  <strong>Guardian contact verification</strong>
                  <p>
                    Phone:{' '}
                    <span className="unverified">
                      OTP verification deferred
                    </span>
                  </p>
                  <p>
                    Email:{' '}
                    <span
                      className={
                        trackingResult.guardianEmailVerifiedAt
                          ? 'verified'
                          : 'unverified'
                      }
                    >
                      {trackingResult.guardianEmailVerifiedAt
                        ? 'Verified'
                        : 'Not verified'}
                    </span>
                    {trackingResult.guardianEmailVerifiedAt &&
                      ` · ${new Date(trackingResult.guardianEmailVerifiedAt).toLocaleString()}`}
                  </p>
                </div>
                {trackingResult.reviewNotes && (
                  <p>
                    <strong>School update:</strong> {trackingResult.reviewNotes}
                  </p>
                )}
              </div>
            )}
          </section>
        )}
        {message && (
          <div className="message" role="status">
            {message}
            {trackingToken &&
              mode === 'application' &&
              message.includes('Save your tracking token') && (
                <div className="token">
                  <strong>Tracking token</strong>
                  <code>{trackingToken}</code>
                  <button
                    type="button"
                    onClick={() =>
                      navigator.clipboard?.writeText(trackingToken)
                    }
                  >
                    Copy token
                  </button>
                </div>
              )}
          </div>
        )}
        {brand?.supportEmail && (
          <p className="support">
            Support:{' '}
            <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>
          </p>
        )}
        {brand?.supportUrl && (
          <p>
            <a href={brand.supportUrl} target="_blank" rel="noreferrer">
              Contact support
            </a>
          </p>
        )}
      </section>
    </main>
  );
}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
