import { describe, expect, it } from "vitest";

import type { ApiClassroomRef, ApiStudent } from "../types/api";
import { buildClassSummaries } from "./classSummary";

const student: ApiStudent = {
  id: "s1",
  displayName: "Max",
  username: "max",
  classroom: {
    id: 1,
    classroomName: "10A",
    room: { id: 1, roomName: "Klassenraum 101", roomNumber: "R101" },
  },
};

const classrooms: ApiClassroomRef[] = [
  {
    id: 1,
    classroomName: "10A",
    room: { id: 1, roomName: "Klassenraum 101", roomNumber: "R101" },
  },
  { id: 7, classroomName: "11A", room: null },
];

describe("buildClassSummaries mit Daten aus der Klassenliste", () => {
  it("kennt auch Klassen ohne Schüler", () => {
    expect(buildClassSummaries(classrooms, [student])).toEqual([
      { name: "10A", id: 1, roomLabel: "Klassenraum 101 (R101)", studentCount: 1 },
      { name: "11A", id: 7, roomLabel: "Nicht angegeben", studentCount: 0 },
    ]);
  });

  it("übernimmt zusätzliche Raumangaben, wenn vorhanden", () => {
    const list = buildClassSummaries(classrooms, [student], {
      rooms: { "11A": "Labor (L2)" },
    });

    expect(list[1]).toEqual({
      name: "11A",
      id: 7,
      roomLabel: "Labor (L2)",
      studentCount: 0,
    });
  });
});
