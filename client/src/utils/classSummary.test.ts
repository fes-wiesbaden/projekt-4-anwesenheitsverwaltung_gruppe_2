
import { describe, expect, it } from "vitest";

import type {
  ApiClassroomRef,
  ApiStudent,
  ApiTimetableEntry,
} from "../types/api";

import {
  buildClassSummaries,
  formatTimeRange,
  sortTimetable,
} from "./classSummary";

const room = {
  id: 1,
  roomName: "Klassenraum 101",
  roomNumber: "R101",
};

const classroom = (
  id: number,
  className: string,
  classroomRoom: ApiClassroomRef["room"] = null,
): ApiClassroomRef => ({
  id,
  classroomName: className,
  room: classroomRoom,
});

const student = (
  id: string,
  classroomId: number,
  className: string,
): ApiStudent => ({
  id,
  displayName: id,
  username: id,
  classroom: {
    id: classroomId,
    classroomName: className,
    room,
  },
});

const studentWithoutClass = (
  id: string,
): ApiStudent => ({
  id,
  displayName: id,
  username: id,
  classroom: null,
});

const entry = (
  day: string,
): ApiTimetableEntry => ({
  id: 1,
  classroomId: 1,
  classroomName: "10A",
  dayOfWeek: day,
  startTime: "07:30:00",
  checkoutTime: "18:00:00",
});

describe("buildClassSummaries", () => {
  it("zählt Schüler und übernimmt Klasseninformationen", () => {
    const result = buildClassSummaries(
      [classroom(1, "10A", room)],
      [
        student("a", 1, "10A"),
        student("b", 1, "10A"),
      ],
    );

    expect(result[0]).toEqual({
      name: "10A",
      id: 1,
      roomLabel: "Klassenraum 101 (R101)",
      studentCount: 2,
    });
  });

  it("behandelt Klassen ohne sichtbare Schüler", () => {
    const result = buildClassSummaries(
      [classroom(2, "10B")],
      [student("a", 1, "10A"), studentWithoutClass("c")],
    );

    expect(result[0]).toEqual({
      name: "10B",
      id: 2,
      roomLabel: "Nicht angegeben",
      studentCount: 0,
    });
  });
});

describe("Stundenplan-Hilfsfunktionen", () => {
  it("sortiert Einträge nach Wochentag", () => {
    const result = sortTimetable([
      entry("WEDNESDAY"),
      entry("MONDAY"),
    ]);

    expect(
      result.map((item) => item.dayOfWeek),
    ).toEqual([
      "MONDAY",
      "WEDNESDAY",
    ]);
  });

  it("formatiert die Unterrichtszeit", () => {
    expect(
      formatTimeRange(entry("MONDAY")),
    ).toBe("07:30 – 18:00 Uhr");
  });
});
