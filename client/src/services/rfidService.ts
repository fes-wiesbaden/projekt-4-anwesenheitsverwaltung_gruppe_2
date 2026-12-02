import {
  ApiError,
  apiFetch,
} from "../api/http";

export interface ApiRfidCard {
  id: string;
  chipId: string;
  active: boolean;
  studentId: string | null;
}

export interface ApiSetRfidResponse {
  requestId: string;
  status: string;
}

export async function startSet(): Promise<ApiSetRfidResponse> {
  return apiFetch<ApiSetRfidResponse>("/rfid/set", {
    method: "POST",
  });
}

export async function getSetStatus(
  requestId: string,
): Promise<ApiSetRfidResponse> {
  return apiFetch<ApiSetRfidResponse>(
    `/rfid/set/status/${requestId}`,
  );
}

export async function getRfidCards(): Promise<ApiRfidCard[]> {
  return apiFetch<ApiRfidCard[]>("/rfid/getall");
}

export async function assignRfid(
  studentId: string,
  rfidId: string,
): Promise<void> {
  await apiFetch<unknown>("/rfid/assign-rfid", {
    method: "POST",
    body: JSON.stringify({
      studentId,
      rfid_Id: rfidId,
    }),
  });
}

export async function unassignRfid(
  studentId: string,
): Promise<void> {
  await apiFetch<unknown>(`/rfid/assign/${studentId}`, {
    method: "DELETE",
  });
}

export async function setCardActive(
  id: string,
  active: boolean,
): Promise<ApiRfidCard> {
  return apiFetch<ApiRfidCard>(
    `/rfid/${id}/active?active=${active}`,
    { method: "PATCH" },
  );
}

export function describeAssignError(
  err: unknown,
): string {
  if (err instanceof ApiError) {
    if (err.status === 409) {
      return (
        "Zuweisung fehlgeschlagen: Karte ist inaktiv " +
        "oder bereits anderweitig zugewiesen."
      );
    }
    if (err.status === 404) {
      return "Karte oder Schüler wurde nicht gefunden.";
    }
  }
  return "Zuweisung fehlgeschlagen.";
}
