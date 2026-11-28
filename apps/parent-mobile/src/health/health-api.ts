/** Fetches health records only for consented guardian-linked children via the parent portal API. */
export type ParentHealthProfile = {
  id: string;
  studentId: string;
  bloodGroup?: string | null;
  allergies?: string | null;
  medicalConditions?: string | null;
  medicationNotes?: string | null;
  emergencyMedicalNotes?: string | null;
};
export type ParentHealthEvent = {
  id: string;
  studentId: string;
  eventType: string;
  summary: string;
  occurredAt?: string | null;
  treatment?: string | null;
};
export type ParentHealthData = {
  profiles: ParentHealthProfile[];
  events: ParentHealthEvent[];
};

export async function getMyChildrenHealth(
  apiBase: string,
  org: string,
  school: string,
  token: string,
): Promise<ParentHealthData> {
  const url = `${apiBase.replace(/\/$/, '')}/api/v1/${org}/${school}/portal/health`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error('Health summary is not available');
  const body = (await response.json()) as { data: ParentHealthData };
  return body.data;
}
