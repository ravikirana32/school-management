import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

export type StudentLibraryScreenProps = {
  api: string;
  organizationId: string;
  schoolId: string;
  token: string;
};

type LibraryReminder = {
  title: string;
  overdue?: boolean;
  dueAt: string;
};

type LibraryLoan = {
  copy?: {
    book?: { title?: string | null } | null;
    accessionNumber?: string | null;
  } | null;
  returnedAt?: string | null;
  dueAt: string;
};

type LibraryReservation = {
  book?: { title?: string | null } | null;
  status: string;
  queuePosition?: number | null;
  pickupExpiresAt?: string | null;
};

type LibraryData = {
  loans?: LibraryLoan[];
  reservations?: LibraryReservation[];
  reminders?: LibraryReminder[];
};

type LibraryResponse = {
  error?: string;
  data?: LibraryData;
};

const EMPTY_LIBRARY: Required<LibraryData> = {
  loans: [],
  reservations: [],
  reminders: [],
};

export function StudentLibraryScreen({ api, organizationId, schoolId, token }: StudentLibraryScreenProps) {
  const [data, setData] = useState<LibraryData>(EMPTY_LIBRARY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${api.replace(/\/+$/, "")}/api/v1/students/me/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/library`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      const body = await response.json() as LibraryResponse;
      if (!response.ok) throw new Error(body.error || `Library request failed (${response.status})`);
      setData(body.data || EMPTY_LIBRARY);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : "Unable to load library");
    } finally {
      setBusy(false);
    }
  }, [api, organizationId, schoolId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const card = (title: string, subtitle: string) => (
    <View key={`${title}-${subtitle}`} style={{ padding: 10, borderWidth: 1, borderColor: "#d8dee8", borderRadius: 8, marginBottom: 8 }}>
      <Text style={{ fontWeight: "700", color: "#15253b" }}>{title}</Text>
      <Text style={{ color: "#475569", marginTop: 4 }}>{subtitle}</Text>
    </View>
  );

  const reminders = data.reminders || [];
  const loans = data.loans || [];
  const reservations = data.reservations || [];

  return (
    <View style={{ marginTop: 12, padding: 12, backgroundColor: "#f7fafc", borderRadius: 10 }}>
      <Text style={{ fontSize: 18, fontWeight: "800", marginBottom: 8 }}>Library · My Books</Text>
      {busy ? <ActivityIndicator /> : null}
      {error ? <Text style={{ color: "#b91c1c", marginBottom: 8 }}>{error}</Text> : null}
      <TouchableOpacity onPress={() => void load()} style={{ padding: 9, backgroundColor: "#2563eb", borderRadius: 6, alignSelf: "flex-start", marginBottom: 10 }}>
        <Text style={{ color: "#fff", fontWeight: "700" }}>Refresh</Text>
      </TouchableOpacity>
      <Text style={{ fontWeight: "700", marginBottom: 6 }}>Due / Overdue reminders ({reminders.length})</Text>
      {reminders.map(reminder => card(
        reminder.title,
        `${reminder.overdue ? "OVERDUE" : "DUE SOON"} · ${new Date(reminder.dueAt).toLocaleDateString()}`,
      ))}
      <Text style={{ fontWeight: "700", marginVertical: 6 }}>Loans & history ({loans.length})</Text>
      {loans.map(loan => card(
        loan.copy?.book?.title || "Book",
        `${loan.returnedAt ? `Returned ${new Date(loan.returnedAt).toLocaleDateString()}` : `Due ${new Date(loan.dueAt).toLocaleDateString()}`} · ${loan.copy?.accessionNumber || "copy"}`,
      ))}
      <Text style={{ fontWeight: "700", marginVertical: 6 }}>Reservations ({reservations.length})</Text>
      {reservations.map(reservation => card(
        reservation.book?.title || "Book",
        `${reservation.status}${reservation.queuePosition ? ` · Queue #${reservation.queuePosition}` : ""}${reservation.pickupExpiresAt ? ` · Pick up by ${new Date(reservation.pickupExpiresAt).toLocaleString()}` : ""}`,
      ))}
    </View>
  );
}
