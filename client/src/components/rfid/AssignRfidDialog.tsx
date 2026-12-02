import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";

import {
  assignRfid,
  describeAssignError,
  type ApiRfidCard,
} from "../../services/rfidService";
import type { ApiStudent } from "../../types/api";

interface Props {
  open: boolean;
  card: ApiRfidCard | null;
  students: ApiStudent[];
  onClose: () => void;
  onAssigned: (message: string) => void;
}

function AssignRfidDialogContent({
  card,
  students,
  onClose,
  onAssigned,
}: Omit<Props, "open">) {
  const [studentId, setStudentId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!card) {
    return null;
  }

  const labelFor = (student: ApiStudent) => {
    const classroom =
      student.classroom?.classroomName ?? "";
    const current =
      card.studentId === student.id
        ? " — aktuell zugewiesen"
        : "";

    return `${student.displayName}${
      classroom ? ` (${classroom})` : ""
    }${current}`;
  };

  const close = () => {
    if (saving) return;
    onClose();
  };

  const submit = async () => {
    const student = students.find(
      (item) => item.id === studentId,
    );

    if (!student || !studentId || saving) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await assignRfid(studentId, card.id);
      onAssigned(
        `Karte ${card.chipId} wurde ${student.displayName} zugewiesen.`,
      );
    } catch (err) {
      setError(describeAssignError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={close}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>
        Schüler zuweisen
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && (
            <Alert severity="error">{error}</Alert>
          )}

          <p>
            Karte{" "}
            <span className="rfid-chip-id">
              {card.chipId}
            </span>{" "}
            einem Schüler zuweisen.
          </p>

          <TextField
            select
            label="Schüler"
            value={studentId}
            onChange={(event) =>
              setStudentId(event.target.value)
            }
            disabled={saving}
          >
            {students.map((student) => (
              <MenuItem
                key={student.id}
                value={student.id}
                disabled={
                  student.rfidChip != null &&
                  student.rfidChip.id !== card.id
                }
              >
                {labelFor(student)}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={close} disabled={saving}>
          Abbrechen
        </Button>

        <Button
          variant="contained"
          onClick={() => void submit()}
          disabled={saving || !studentId}
        >
          {saving ? "Wird zugewiesen..." : "Zuweisen"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AssignRfidDialog(props: Props) {
  const { open, ...rest } = props;

  if (!open) {
    return null;
  }

  return <AssignRfidDialogContent {...rest} />;
}

export default AssignRfidDialog;
