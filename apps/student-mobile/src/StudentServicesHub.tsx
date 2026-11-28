import React, { useCallback, useEffect, useState } from "react";
import { readStudentCache, writeStudentCache } from "./studentOfflineCache";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

type Props = {
  api: string;
  organizationId: string;
  schoolId: string;
  studentId: string;
  token: string;
};

type LibraryLoan = {
  id: string;
  returnedAt?: string | null;
  dueAt: string;
  fineAmount?: number | string | null;
  copy?: {
    accessionNumber?: string | null;
    book?: { title?: string | null; author?: string | null } | null;
  } | null;
};

type LibraryReservation = {
  id: string;
  status: string;
  expiresAt?: string | null;
};

type LibraryData = {
  loans: LibraryLoan[];
  reservations: LibraryReservation[];
};

type TransportStop = {
  id: string;
  sequence: number;
  name: string;
  pickupTime?: string | null;
  dropTime?: string | null;
};

type TransportAllocation = {
  id: string;
  academicYear: string;
  monthlyFee: number | string;
  route?: {
    name?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    stops?: TransportStop[];
  } | null;
};

type StudentTransportEvent = {
  tripId: string;
  eventAt: string;
  eventType: string;
  direction: string;
};

type TransportData = {
  allocations: TransportAllocation[];
  recentStudentEvents: StudentTransportEvent[];
};

type JsonRecord = Record<string, unknown>;

const EMPTY_LIBRARY: LibraryData = { loans: [], reservations: [] };
const EMPTY_TRANSPORT: TransportData = { allocations: [], recentStudentEvents: [] };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

async function getData<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = isRecord(body) && typeof body.error === "string" ? body.error : `Service request failed (${response.status})`;
    throw new Error(message);
  }
  if (!isRecord(body) || !isRecord(body.data)) throw new Error("Unexpected service response");
  return body.data as T;
}

export function StudentServicesHub({ api, organizationId, schoolId, studentId, token }: Props) {
  const [library, setLibrary] = useState<LibraryData>(EMPTY_LIBRARY);
  const [transport, setTransport] = useState<TransportData>(EMPTY_TRANSPORT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [showingCache, setShowingCache] = useState(false);
  const [cacheFresh, setCacheFresh] = useState<boolean | null>(null);
  const root = `${api.replace(/\/$/, "")}/api/v1/students/me/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [libraryData, transportData] = await Promise.all([
        getData<LibraryData>(`${root}/library`, token),
        getData<TransportData>(`${root}/transport`, token),
      ]);
      if (!Array.isArray(libraryData.loans) || !Array.isArray(libraryData.reservations) ||
        !Array.isArray(transportData.allocations) || !Array.isArray(transportData.recentStudentEvents)) {
        throw new Error("Student services response contract is invalid");
      }
      setLibrary(libraryData);
      setTransport(transportData);
      setShowingCache(false);
      setCachedAt(Date.now());
      await Promise.all([
        writeStudentCache(organizationId, schoolId, studentId, "library", libraryData),
        writeStudentCache(organizationId, schoolId, studentId, "transport", transportData),
      ]);
    } catch (caught: unknown) {
      const [cachedLibrary, cachedTransport] = await Promise.all([
        readStudentCache<LibraryData>(organizationId, schoolId, studentId, "library"),
        readStudentCache<TransportData>(organizationId, schoolId, studentId, "transport"),
      ]);
      if (cachedLibrary || cachedTransport) {
        if (cachedLibrary) {
          setLibrary(cachedLibrary.data);
          setCachedAt(cachedLibrary.savedAt);
        }
        if (cachedTransport) {
          setTransport(cachedTransport.data);
          setCachedAt(cachedTransport.savedAt);
        }
        setCacheFresh(Boolean(cachedLibrary && cachedLibrary.fresh) && Boolean(cachedTransport && cachedTransport.fresh));
        setShowingCache(true);
        setError("Showing saved offline data. It may be outdated.");
      } else {
        setError(caught instanceof Error ? caught.message : "Unable to load student services");
      }
    } finally {
      setLoading(false);
    }
  }, [root, token, organizationId, schoolId, studentId]);

  useEffect(() => {
    void Promise.all([
      readStudentCache<LibraryData>(organizationId, schoolId, studentId, "library"),
      readStudentCache<TransportData>(organizationId, schoolId, studentId, "transport"),
    ]).then(([cachedLibrary, cachedTransport]) => {
      if (cachedLibrary) {
        setLibrary(cachedLibrary.data);
        setCachedAt(cachedLibrary.savedAt);
      }
      if (cachedTransport) {
        setTransport(cachedTransport.data);
        setCachedAt(cachedTransport.savedAt);
      }
      setCacheFresh(Boolean(cachedLibrary && cachedLibrary.fresh) && Boolean(cachedTransport && cachedTransport.fresh));
      if (cachedLibrary || cachedTransport) setShowingCache(true);
    }).finally(() => void load());
  }, [organizationId, schoolId, studentId, load]);

  const outstanding = library.loans.filter(loan => !loan.returnedAt);
  const overdue = outstanding.filter(loan => new Date(loan.dueAt).getTime() < Date.now());

  return (
    <View style={s.container}>
      <Text style={s.heading}>Student services</Text>
      <Text style={s.intro}>Student-scoped services. Data is fetched using your active student account link.</Text>
      {showingCache ? (
        <Text accessibilityRole="alert" style={s.error}>
          Offline / cached view · {cacheFresh === false ? "Cache is stale; refresh when online." : "Saved cache is within freshness window."}
          {cachedAt ? ` · Saved ${new Date(cachedAt).toLocaleString()}` : ""}
        </Text>
      ) : null}
      <TouchableOpacity onPress={() => void load()} style={s.refresh}>
        <Text style={s.action}>Refresh services</Text>
      </TouchableOpacity>
      {loading ? <ActivityIndicator /> : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <View style={s.card}>
        <Text style={s.title}>Library</Text>
        <Text style={s.description}>Your issued books and reservation status</Text>
        <Text style={s.summary}>Active loans: {outstanding.length} · Overdue: {overdue.length} · Reservations: {library.reservations.length}</Text>
        {library.loans.length ? library.loans.map(loan => (
          <View key={loan.id} style={s.item}>
            <Text style={s.bold}>{loan.copy?.book?.title || "Book"}{loan.returnedAt ? " · Returned" : ""}</Text>
            <Text>Author: {loan.copy?.book?.author || "—"}</Text>
            <Text>Accession: {loan.copy?.accessionNumber || "—"} · Due: {loan.dueAt ? new Date(loan.dueAt).toLocaleDateString() : "—"}</Text>
            {!loan.returnedAt && new Date(loan.dueAt).getTime() < Date.now() ? (
              <Text style={s.error}>Overdue · Fine ₹{loan.fineAmount || "0"}</Text>
            ) : null}
          </View>
        )) : <Text style={s.muted}>No library loans found.</Text>}
        {library.reservations.map(reservation => (
          <Text key={reservation.id} style={s.muted}>
            Reservation · {reservation.status} · expires {reservation.expiresAt ? new Date(reservation.expiresAt).toLocaleDateString() : "—"}
          </Text>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.title}>Transport</Text>
        <Text style={s.description}>Your active route and pickup/drop details</Text>
        {transport.allocations.length ? transport.allocations.map(allocation => (
          <View key={allocation.id} style={s.item}>
            <Text style={s.bold}>{allocation.route?.name || "Assigned route"}</Text>
            <Text>Academic year: {allocation.academicYear} · Monthly fee ₹{allocation.monthlyFee}</Text>
            <Text>Schedule: {allocation.route?.startTime || "—"} – {allocation.route?.endTime || "—"}</Text>
            {allocation.route?.stops?.map(stop => (
              <Text key={stop.id} style={s.stop}>
                {stop.sequence}. {stop.name} · pickup {stop.pickupTime || "—"} · drop {stop.dropTime || "—"}
              </Text>
            ))}
          </View>
        )) : <Text style={s.muted}>No active transport allocation found.</Text>}
        {transport.recentStudentEvents.length > 0 ? (
          <View style={s.item}>
            <Text style={s.bold}>Recent trip events</Text>
            {transport.recentStudentEvents.map((event, index) => (
              <Text key={`${event.tripId}-${index}`} style={s.muted}>
                {new Date(event.eventAt).toLocaleString()} · {event.eventType} · {event.direction}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
      <View style={s.card}>
        <Text style={s.title}>Canteen</Text>
        <Text style={s.description}>Open the Canteen section below to view menus and order history.</Text>
        <Text style={s.available}>Available</Text>
      </View>
      <Text style={s.footer}>Only records associated with the authenticated student account are requested. Staff/student identifiers are not accepted from the client.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { gap: 10 },
  heading: { fontSize: 18, fontWeight: "800", color: "#172033" },
  intro: { fontSize: 12, color: "#667085", lineHeight: 18 },
  refresh: { alignSelf: "flex-start", padding: 8, borderWidth: 1, borderColor: "#d8e0ea", borderRadius: 8 },
  action: { fontSize: 12, color: "#2457c5", fontWeight: "700" },
  card: { borderWidth: 1, borderColor: "#e0e6ef", borderRadius: 10, padding: 12, gap: 6, backgroundColor: "#fff" },
  title: { fontSize: 15, fontWeight: "800", color: "#263246" },
  description: { fontSize: 12, color: "#475467" },
  summary: { fontSize: 12, color: "#475467", fontWeight: "700" },
  item: { borderTopWidth: 1, borderTopColor: "#edf0f5", paddingTop: 7, marginTop: 4, gap: 2 },
  bold: { fontSize: 13, fontWeight: "700", color: "#27364b" },
  stop: { fontSize: 11, color: "#596579", marginLeft: 6 },
  muted: { fontSize: 11, color: "#667085", lineHeight: 16 },
  error: { fontSize: 12, color: "#b42318" },
  available: { fontSize: 11, color: "#16703b", fontWeight: "700" },
  footer: { fontSize: 11, color: "#667085", lineHeight: 16 },
});
