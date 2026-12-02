import { apiFetch } from "../api/http";
import type {
  ApiClassroomRef,
  ApiTimetableEntry,
} from "../types/api";

export async function getAvailableClassrooms(): Promise<ApiClassroomRef[]> {
  return apiFetch<ApiClassroomRef[]>("/classroom/allClassrooms");
}

export function getTimetable(
  classroomId: number,
): Promise<ApiTimetableEntry[]> {
  return apiFetch<ApiTimetableEntry[]>(
    `/classroom/${classroomId}/timetable`,
  );
}
