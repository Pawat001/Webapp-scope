import { Check, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FormField, NumberInput } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatScore } from "@/domain/scoring";
import type { EntryDecision, WorkEntry } from "@/domain/types";
import type { EntryReviewInput } from "@/services";

interface Props {
  entry: WorkEntry;
  canReview: boolean;
  busy: boolean;
  onDecide: (input: EntryReviewInput) => void;
}

/** Admin's decision on one entry. The staff member's proposed score stays visible and unchanged. */
export function EntryReviewPanel({ entry, canReview, busy, onDecide }: Props) {
  const [score, setScore] = useState<number | null>(
    entry.review.approvedScore ?? entry.proposedScore,
  );
  const [comment, setComment] = useState(entry.review.comment);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setScore(entry.review.approvedScore ?? entry.proposedScore);
    setComment(entry.review.comment);
    setError(null);
  }, [entry.id, entry.review.approvedScore, entry.review.comment, entry.proposedScore]);

  const adjusted = score !== null && score !== entry.proposedScore;
  const decide = (decision: EntryDecision) => {
    if (decision === "approved" && (score === null || score < 0))
      return setError("กรุณากรอกคะแนนที่อนุมัติ (ต้องไม่ติดลบ)");
    if (decision === "approved" && adjusted && !comment.trim())
      return setError("กรุณาระบุเหตุผลที่ปรับคะแนน");
    if (decision !== "approved" && !comment.trim()) return setError("กรุณาระบุเหตุผลหรือสิ่งที่ต้องแก้ไข");
    setError(null);
    onDecide({
      decision,
      approvedScore: decision === "approved" && adjusted ? score : null,
      comment,
    });
  };

  return (
    <div className="rounded-md border border-primary/20 bg-primary-soft/50 p-4">
      <p className="text-sm font-semibold">ผลการตรวจของผู้ตรวจ</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-[9rem_10rem_minmax(0,1fr)]">
        <div>
          <p className="text-xs font-medium text-muted-foreground">คะแนนที่บุคลากรเสนอ</p>
          <p className="tabular mt-1 text-2xl font-semibold">{formatScore(entry.proposedScore)}</p>
        </div>
        <FormField label="คะแนนที่อนุมัติ" help={adjusted ? "ต่างจากคะแนนที่เสนอ" : undefined}>
          {(c) => (
            <NumberInput
              {...c}
              value={score}
              min={0}
              disabled={!canReview}
              onChange={setScore}
              className="bg-card"
            />
          )}
        </FormField>
        <FormField label="ความเห็นถึงบุคลากร" error={error}>
          {(c) => (
            <Textarea
              {...c}
              rows={2}
              value={comment}
              disabled={!canReview}
              onChange={(e) => setComment(e.target.value)}
              className="bg-card"
            />
          )}
        </FormField>
      </div>
      {canReview && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => decide("approved")}>
            <Check /> อนุมัติรายการ
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("revision")}>
            <RotateCcw /> ให้แก้ไข
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => decide("rejected")}
          >
            <X /> ไม่อนุมัติรายการ
          </Button>
        </div>
      )}
    </div>
  );
}
