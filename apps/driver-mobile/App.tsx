import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import {
  readDriverConfig,
  saveDriverConfig,
  clearDriverConfig,
  type DriverConfig,
} from './src/driver-session';
type AttendanceRoster = {
  allocations: Array<{ studentId: string; stopId: string }>;
  attendance: Array<{
    studentId: string;
    stopId: string;
    status: string;
    handoverTo?: string | null;
  }>;
  trip: {
    id: string;
    route: { stops: Array<{ id: string; name: string; sequence: number }> };
  };
  personnel: { fullName: string };
};
type Assignment = {
  personnel: {
    fullName: string;
    phone?: string | null;
    licenseExpiry?: string | null;
  };
  routes: Array<{
    id: string;
    name: string;
    startTime?: string;
    endTime?: string;
    stops: Array<{
      id: string;
      name: string;
      sequence: number;
      pickupTime?: string | null;
      dropTime?: string | null;
    }>;
    trips: Array<{
      id: string;
      tripDate: string;
      direction: string;
      status: string;
      events: Array<{
        eventType: string;
        eventAt: string;
        notes?: string | null;
      }>;
    }>;
  }>;
};
function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
export default function App() {
  const [cfg, setCfg] = useState<DriverConfig>({
      apiBase: '',
      organizationId: '',
      schoolId: '',
      token: '',
    }),
    [data, setData] = useState<Assignment | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [note, setNote] = useState(''),
    [rosters, setRosters] = useState<Record<string, AttendanceRoster>>({}),
    [attBusy, setAttBusy] = useState(''),
    [handoverTo, setHandoverTo] = useState(''),
    [gpsLat, setGpsLat] = useState(''),
    [gpsLon, setGpsLon] = useState(''),
    [incidentTitle, setIncidentTitle] = useState(''),
    [incidentCategory, setIncidentCategory] = useState('BREAKDOWN'),
    [incidentSeverity, setIncidentSeverity] = useState('MEDIUM');
  useEffect(() => {
    void readDriverConfig().then((v) => v && setCfg(v));
  }, []);
  async function connect() {
    setLoading(true);
    setError('');
    try {
      await saveDriverConfig(cfg);
      const url = `${cfg.apiBase.replace(/\/$/, '')}/api/v1/${cfg.organizationId}/${cfg.schoolId}/transport/driver/mobile/me`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${cfg.token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json.data);
      setNote(
        'Connected. Your assigned routes and today trips are shown below.',
      );
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Connection failed'));
    } finally {
      setLoading(false);
    }
  }
  async function loadAttendance(tripId: string) {
    setAttBusy(tripId);
    setError('');
    try {
      const url = `${cfg.apiBase.replace(/\/$/, '')}/api/v1/${cfg.organizationId}/${cfg.schoolId}/transport/driver/mobile/trips/${tripId}/attendance`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${cfg.token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setRosters((p) => ({ ...p, [tripId]: json.data }));
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Attendance roster failed'));
    } finally {
      setAttBusy('');
    }
  }
  async function recordAttendance(
    tripId: string,
    studentId: string,
    stopId: string,
    status: string,
  ) {
    try {
      const url = `${cfg.apiBase.replace(/\/$/, '')}/api/v1/${cfg.organizationId}/${cfg.schoolId}/transport/driver/mobile/trips/${tripId}/attendance`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.token}`,
        },
        body: JSON.stringify({
          studentId,
          stopId,
          status,
          handoverTo: status === 'HANDED_OVER' ? handoverTo : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      await loadAttendance(tripId);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Attendance update failed'));
    }
  }
  async function reportIncident() {
    try {
      const url = `${cfg.apiBase.replace(/\/$/, '')}/api/v1/${cfg.organizationId}/${cfg.schoolId}/transport/driver/mobile/incidents`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.token}`,
        },
        body: JSON.stringify({
          title: incidentTitle,
          category: incidentCategory,
          severity: incidentSeverity,
          description: 'Reported from driver mobile',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setIncidentTitle('');
      setNote('Incident report submitted to school transport administration.');
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Incident report failed'));
    }
  } // P562 GPS consent-aware location update foundation (manual-coordinate provider until native GPS is added).
  async function submitLocation(latitude: number, longitude: number) {
    try {
      const url = `${cfg.apiBase.replace(/\/$/, '')}/api/v1/${cfg.organizationId}/${cfg.schoolId}/transport/driver/mobile/gps/location`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.token}`,
        },
        body: JSON.stringify({ latitude, longitude, accuracyMeters: 100 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setNote(
        `Location update accepted by provider ${json.data.provider}. Expires ${new Date(json.data.expiresAt).toLocaleString()}.`,
      );
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'GPS update failed'));
    }
  }
  async function disconnect() {
    await clearDriverConfig();
    setData(null);
    setCfg({ apiBase: '', organizationId: '', schoolId: '', token: '' });
  }
  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.page}>
        <Text accessibilityRole="header" style={s.title}>
          Transport Driver
        </Text>
        <Text style={s.subtitle}>
          School transport · Driver mobile foundation
        </Text>
        <View style={s.card}>
          <Text accessibilityRole="header" style={s.section}>
            Secure connection
          </Text>
          {(['apiBase', 'organizationId', 'schoolId', 'token'] as const).map(
            (k) => (
              <TextInput
                key={k}
                accessibilityLabel={`Connection ${k}`}
                style={s.input}
                placeholder={
                  {
                    apiBase: 'API base URL',
                    organizationId: 'Organization ID',
                    schoolId: 'School ID',
                    token: 'Bearer token',
                  }[k]
                }
                autoCapitalize="none"
                secureTextEntry={k === 'token'}
                value={cfg[k]}
                onChangeText={(v) => setCfg((p) => ({ ...p, [k]: v }))}
              />
            ),
          )}
          <TouchableOpacity
            accessibilityRole="button"
            style={s.primary}
            disabled={loading}
            onPress={() => void connect()}
          >
            <Text style={s.primaryText}>
              {loading ? 'Connecting…' : 'Connect / Refresh'}
            </Text>
          </TouchableOpacity>
          {data ? (
            <TouchableOpacity
              accessibilityRole="button"
              style={s.secondary}
              onPress={() => void disconnect()}
            >
              <Text style={s.secondaryText}>
                Disconnect / Clear credentials
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {error ? <Text style={s.error}>{error}</Text> : null}
        {note ? <Text style={s.notice}>{note}</Text> : null}
        {data ? (
          <>
            <View style={s.card}>
              <Text accessibilityRole="header" style={s.section}>
                Driver profile
              </Text>
              <Text style={s.name}>{data.personnel.fullName}</Text>
              <Text style={s.hint}>
                {data.personnel.phone || 'Phone not configured'}
                {data.personnel.licenseExpiry
                  ? ` · License expires ${new Date(data.personnel.licenseExpiry).toLocaleDateString()}`
                  : ''}
              </Text>
            </View>
            {data.routes.map((r) => (
              <View style={s.card} key={r.id}>
                <Text accessibilityRole="header" style={s.section}>
                  {r.name}
                </Text>
                <Text style={s.hint}>
                  {r.startTime || '—'} – {r.endTime || '—'}
                </Text>
                <Text style={s.label}>Stops</Text>
                {r.stops.map((st) => (
                  <Text style={s.stop} key={st.id}>
                    {st.sequence}. {st.name}
                    {st.pickupTime ? ` · ${st.pickupTime}` : ''}
                  </Text>
                ))}
                <Text style={s.label}>Today / assigned trips</Text>
                {r.trips.length ? (
                  r.trips.map((t) => (
                    <View style={s.card} key={t.id}>
                      <Text style={s.trip}>
                        {new Date(t.tripDate).toLocaleString()} · {t.direction}{' '}
                        · {t.status}
                      </Text>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={s.secondary}
                        onPress={() => void loadAttendance(t.id)}
                      >
                        <Text style={s.secondaryText}>
                          {attBusy === t.id
                            ? 'Loading roster…'
                            : 'Load pickup/drop attendance roster'}
                        </Text>
                      </TouchableOpacity>
                      {rosters[t.id] ? (
                        <View>
                          <Text style={s.label}>
                            Students assigned to route
                          </Text>
                          <TextInput
                            accessibilityLabel="Handover recipient name"
                            style={s.input}
                            placeholder="Handover recipient name (required for handover)"
                            value={handoverTo}
                            onChangeText={setHandoverTo}
                          />
                          {rosters[t.id]?.allocations.map((a) => {
                            const existing = rosters[t.id]?.attendance.find(
                              (x) =>
                                x.studentId === a.studentId &&
                                x.stopId === a.stopId,
                            );
                            return (
                              <View key={a.studentId + a.stopId} style={s.card}>
                                <Text style={s.stop}>
                                  Student {a.studentId} · Stop {a.stopId}
                                </Text>
                                <Text style={s.hint}>
                                  Status: {existing?.status || 'WAITING'}
                                </Text>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    flexWrap: 'wrap',
                                    gap: 6,
                                  }}
                                >
                                  {[
                                    'PICKED_UP',
                                    'DROPPED_OFF',
                                    'ABSENT',
                                    'MISSED_STOP',
                                    'HANDED_OVER',
                                  ].map((st) => (
                                    <TouchableOpacity
                                      accessibilityRole="button"
                                      key={st}
                                      style={s.secondary}
                                      accessibilityLabel={`${st} student ${a.studentId}`}
                                      onPress={() =>
                                        void recordAttendance(
                                          t.id,
                                          a.studentId,
                                          a.stopId,
                                          st,
                                        )
                                      }
                                    >
                                      <Text style={s.secondaryText}>{st}</Text>
                                    </TouchableOpacity>
                                  ))}
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  ))
                ) : (
                  <Text style={s.hint}>No trips found for today.</Text>
                )}
              </View>
            ))}
          </>
        ) : null}
        <View style={s.card}>
          <Text accessibilityRole="header" style={s.section}>
            P564 Emergency incident report
          </Text>
          <TextInput
            accessibilityLabel="Incident title"
            style={s.input}
            placeholder="Incident title"
            value={incidentTitle}
            onChangeText={setIncidentTitle}
          />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['BREAKDOWN', 'ACCIDENT', 'SAFETY', 'MEDICAL'].map((v) => (
              <TouchableOpacity
                accessibilityRole="button"
                key={v}
                style={s.secondary}
                accessibilityState={{ selected: incidentCategory === v }}
                onPress={() => setIncidentCategory(v)}
              >
                <Text style={s.secondaryText}>{v}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((v) => (
              <TouchableOpacity
                accessibilityRole="button"
                key={v}
                style={s.secondary}
                accessibilityState={{ selected: incidentSeverity === v }}
                onPress={() => setIncidentSeverity(v)}
              >
                <Text style={s.secondaryText}>{v}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            style={s.primary}
            disabled={!incidentTitle.trim()}
            onPress={() => void reportIncident()}
          >
            <Text style={s.primaryText}>Submit emergency incident report</Text>
          </TouchableOpacity>
        </View>
        <View style={s.card}>
          <Text accessibilityRole="header" style={s.section}>
            P562 GPS consent-aware update foundation
          </Text>
          <Text style={s.hint}>
            Location capture remains opt-in at school/personnel level. This demo
            uses manually entered coordinates until a native location provider
            and device permissions are integrated.
          </Text>
          <TextInput
            accessibilityLabel="Latitude"
            style={s.input}
            keyboardType="numeric"
            placeholder="Latitude (e.g. 12.9716)"
            value={gpsLat}
            onChangeText={setGpsLat}
          />
          <TextInput
            accessibilityLabel="Longitude"
            style={s.input}
            keyboardType="numeric"
            placeholder="Longitude (e.g. 77.5946)"
            value={gpsLon}
            onChangeText={setGpsLon}
          />
          <TouchableOpacity
            accessibilityRole="button"
            style={s.secondary}
            onPress={() => {
              const lat = Number(gpsLat),
                lon = Number(gpsLon);
              if (
                Number.isFinite(lat) &&
                Number.isFinite(lon) &&
                Math.abs(lat) <= 90 &&
                Math.abs(lon) <= 180
              )
                void submitLocation(lat, lon);
              else setError('Enter valid latitude and longitude');
            }}
          >
            <Text style={s.secondaryText}>Send consent-checked location</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.footer}>
          This build is a driver assignment and route viewing foundation. Trip
          start/end and student pickup confirmation workflows are not yet
          available here.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f6fa' },
  page: { padding: 16, gap: 12 },
  title: { fontSize: 28, fontWeight: '800', color: '#172033' },
  subtitle: { color: '#667085', marginTop: -8 },
  card: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e1e7ef',
    gap: 9,
  },
  section: { fontSize: 17, fontWeight: '700', color: '#25354b' },
  input: {
    borderWidth: 1,
    borderColor: '#d6deea',
    borderRadius: 8,
    padding: 10,
    color: '#172033',
  },
  primary: {
    backgroundColor: '#254f91',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
  },
  primaryText: { color: '#fff', fontWeight: '700' },
  secondary: {
    borderWidth: 1,
    borderColor: '#d6deea',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
  },
  secondaryText: { color: '#254f91', fontWeight: '700' },
  name: { fontSize: 20, fontWeight: '700' },
  hint: { fontSize: 12, color: '#667085' },
  label: { fontWeight: '700', marginTop: 6, color: '#344054' },
  stop: { paddingVertical: 5, color: '#344054' },
  trip: {
    padding: 8,
    backgroundColor: '#f6f8fb',
    borderRadius: 6,
    color: '#344054',
  },
  error: { color: '#a12626', padding: 10, backgroundColor: '#fff0f0' },
  notice: { color: '#176b37', padding: 10, backgroundColor: '#eef7f1' },
  footer: { fontSize: 11, color: '#6b7280', padding: 8 },
});
