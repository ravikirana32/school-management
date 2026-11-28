import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

type RouteStop = {
  id: string;
  name: string;
  sequence: number;
  pickupTime?: string | null;
};
type TransportAttendance = {
  status: string;
  recordedAt: string;
  notes?: string | null;
  handoverTo?: string | null;
};
type TransportTrip = {
  direction: string;
  status: string;
  tripDate: string;
  attendance?: TransportAttendance[];
};
type TransportChild = {
  student: { id: string; name: string };
  route: { name: string; stops: RouteStop[] };
  allocationStopId: string;
  vehicle?: { registrationNumber?: string | null } | null;
  trips?: TransportTrip[];
  liveLocation?: {
    latitude: number;
    longitude: number;
    capturedAt: string;
  } | null;
};
type TransportData = { children: TransportChild[] };
type TransportInvoice = {
  id: string;
  invoiceNumber: string;
  billingPeriod: string;
  status: string;
  amountDue: number | string;
  payments?: { receiptNumber?: string; reference?: string }[];
};
type TransportFees = {
  invoices: TransportInvoice[];
  totals?: { invoiced?: number; paid?: number; due?: number };
};
type ApiResponse<T> = { data?: T; error?: string };

const EMPTY_TRANSPORT: TransportData = { children: [] };
const EMPTY_FEES: TransportFees = { invoices: [], totals: {} };

export function ParentTransportScreen({
  api,
  organizationId,
  schoolId,
  token,
}: {
  api: string;
  organizationId: string;
  schoolId: string;
  token: string;
}) {
  const [data, setData] = useState<TransportData>(EMPTY_TRANSPORT);
  const [fees, setFees] = useState<TransportFees>(EMPTY_FEES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const base = `${api.replace(/\/+$/, '')}/api/v1/${encodeURIComponent(organizationId)}/${encodeURIComponent(schoolId)}/parents/portal`;
      const response = await fetch(`${base}/transport`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = (await response.json()) as ApiResponse<TransportData>;
      if (!response.ok)
        throw new Error(
          body.error || `Transport request failed (${response.status})`,
        );
      setData(body.data || EMPTY_TRANSPORT);
      const feeResponse = await fetch(`${base}/transport-fees`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const feeBody = (await feeResponse.json()) as ApiResponse<TransportFees>;
      if (feeResponse.ok) setFees(feeBody.data || EMPTY_FEES);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to load transport',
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
        Transport · Route & Live Status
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
        <Text style={{ color: '#fff', fontWeight: '700' }}>
          Refresh transport
        </Text>
      </TouchableOpacity>
      {(data.children || []).length === 0 && !busy && !error ? (
        <Text style={{ color: '#475569' }}>
          No active transport allocation is available for linked children.
        </Text>
      ) : null}
      <View
        style={{ padding: 10, backgroundColor: '#fff', borderRadius: 8, marginBottom: 10 }}
      >
        <Text style={{ fontWeight: '800', color: '#15253b' }}>
          Transport fees
        </Text>
        <Text style={{ color: '#475569' }}>
              Invoiced ₹{Number(fees.totals?.invoiced || 0).toFixed(2)} · Paid ₹
              {Number(fees.totals?.paid || 0).toFixed(2)} · Outstanding ₹
              {Number(fees.totals?.due || 0).toFixed(2)}
        </Text>
            {(fees.invoices || []).map((invoice) => (
          <Text key={invoice.id} style={{ color: '#334155', marginTop: 5 }}>
            {invoice.invoiceNumber} · {invoice.billingPeriod} · {invoice.status}{' '}
            · Due ₹{Number(invoice.amountDue).toFixed(2)} · Receipt refs:{' '}
            {invoice.payments
              ?.map((payment) => payment.receiptNumber || payment.reference)
              .join(', ') || '—'}
          </Text>
        ))}
      </View>
      {(data.children || []).map((child) => (
        <View key={child.student.id} style={{ marginBottom: 10 }}>
          <Text style={{ fontWeight: '800', fontSize: 16, color: '#15253b' }}>
            {child.student.name} · {child.route.name}
          </Text>
          {card('Vehicle', child.vehicle?.registrationNumber || 'Not assigned')}
          {card(
            'Allocated stop',
            child.route.stops.find(
              (stop) => stop.id === child.allocationStopId,
            )?.name || 'Stop not found',
          )}
          {card(
            'Route stops',
            (child.route.stops || [])
              .map(
                (stop) =>
                  `${stop.sequence}. ${stop.name}${stop.pickupTime ? ` · ${stop.pickupTime}` : ''}`,
              )
              .join('  →  ') || 'No stops',
          )}
          {(child.trips || []).map((trip) =>
            card(
              `${trip.direction} · ${trip.status}`,
              `${new Date(trip.tripDate).toLocaleString()} · ${(trip.attendance || []).length} attendance record(s)`,
            ),
          )}
          {child.liveLocation
            ? card(
                'Live vehicle location',
                `${child.liveLocation.latitude.toFixed(5)}, ${child.liveLocation.longitude.toFixed(5)} · captured ${new Date(child.liveLocation.capturedAt).toLocaleTimeString()} · valid for recent location only`,
              )
            : card(
                'Live location',
                'Not available. GPS must be enabled, driver consent active, and location recent (5 minutes).',
              )}
          {(child.trips || []).flatMap((trip) =>
            (trip.attendance || []).map((record) =>
              card(
                `Student status · ${record.status}`,
                `${new Date(record.recordedAt).toLocaleString()} · ${record.notes || ''}${record.handoverTo ? ` · Handed to ${record.handoverTo}` : ''}`,
              ),
            ),
          )}
        </View>
      ))}
    </View>
  );
}
