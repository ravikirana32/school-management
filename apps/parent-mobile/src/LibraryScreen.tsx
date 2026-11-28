import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';

export type ParentLibraryScreenProps = {
  api: string;
  organizationId: string;
  schoolId: string;
  token: string;
};

type LibraryReminder = { title: string; overdue: boolean; dueAt: string };
type LibraryLoan = {
  copy?: { book?: { title?: string }; accessionNumber?: string };
  returnedAt?: string | null;
  dueAt: string;
};
type LibraryReservation = {
  book?: { title?: string };
  status: string;
  queuePosition?: number | null;
  pickupExpiresAt?: string | null;
};
type LibraryData = {
  loans: LibraryLoan[];
  reservations: LibraryReservation[];
  reminders: LibraryReminder[];
};
type LibraryResponse = { data?: LibraryData; error?: string };

const EMPTY_LIBRARY: LibraryData = {
  loans: [],
  reservations: [],
  reminders: [],
};

export function ParentLibraryScreen({
  api,
  organizationId,
  schoolId,
  token,
}: ParentLibraryScreenProps) {
  const [data, setData] = useState<LibraryData>(EMPTY_LIBRARY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        `${api.replace(/\/+$/, '')}/api/v1/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/parents/portal/library`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      const body = (await response.json()) as LibraryResponse;
      if (!response.ok)
        throw new Error(
          body.error || `Library request failed (${response.status})`,
        );
      setData(body.data || EMPTY_LIBRARY);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to load library',
      );
    } finally {
      setBusy(false);
    }
  }, [api, organizationId, schoolId, token]);
  useEffect(() => {
    void load();
  }, [load]);
  const card = (title: string, subtitle: string) => (
    <View
      key={`${title}-${subtitle}`}
      style={{
        padding: 10,
        borderWidth: 1,
        borderColor: '#d8dee8',
        borderRadius: 8,
        marginBottom: 8,
      }}
    >
      <Text style={{ fontWeight: '700', color: '#15253b' }}>{title}</Text>
      <Text style={{ color: '#475569', marginTop: 4 }}>{subtitle}</Text>
    </View>
  );
  return (
    <View
      style={{
        marginTop: 12,
        padding: 12,
        backgroundColor: '#f7fafc',
        borderRadius: 10,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '800', marginBottom: 8 }}>
        Library · Family Books
      </Text>
      {busy ? <ActivityIndicator /> : null}
      {error ? (
        <Text style={{ color: '#b91c1c', marginBottom: 8 }}>{error}</Text>
      ) : null}
      <TouchableOpacity
        onPress={() => void load()}
        style={{
          padding: 9,
          backgroundColor: '#2563eb',
          borderRadius: 6,
          alignSelf: 'flex-start',
          marginBottom: 10,
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '700' }}>Refresh</Text>
      </TouchableOpacity>
      <Text style={{ fontWeight: '700', marginBottom: 6 }}>
        Due / Overdue reminders ({data.reminders?.length || 0})
      </Text>
      {(data.reminders || []).map((reminder) =>
        card(
          reminder.title,
          `${reminder.overdue ? 'OVERDUE' : 'DUE SOON'} · ${new Date(reminder.dueAt).toLocaleDateString()}`,
        ),
      )}
      <Text style={{ fontWeight: '700', marginVertical: 6 }}>
        Loans & history ({data.loans?.length || 0})
      </Text>
      {(data.loans || []).map((loan) =>
        card(
          loan.copy?.book?.title || 'Book',
          `${loan.returnedAt ? `Returned ${new Date(loan.returnedAt).toLocaleDateString()}` : `Due ${new Date(loan.dueAt).toLocaleDateString()}`} · ${loan.copy?.accessionNumber || 'copy'}`,
        ),
      )}
      <Text style={{ fontWeight: '700', marginVertical: 6 }}>
        Reservations ({data.reservations?.length || 0})
      </Text>
      {(data.reservations || []).map((reservation) =>
        card(
          reservation.book?.title || 'Book',
          `${reservation.status}${reservation.queuePosition ? ` · Queue #${reservation.queuePosition}` : ''}${reservation.pickupExpiresAt ? ` · Pick up by ${new Date(reservation.pickupExpiresAt).toLocaleString()}` : ''}`,
        ),
      )}
    </View>
  );
}
