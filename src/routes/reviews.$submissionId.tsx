import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { ReviewDetailPage } from "@/features/review/review-detail-page";

export const Route = createFileRoute("/reviews/$submissionId")({
  head: () => ({
    meta: [
      { title: "ตรวจแบบประเมิน · ระบบประเมินภาระงาน" },
      { name: "description", content: "ตรวจข้อมูลภาระงาน หลักฐาน และคะแนนของบุคลากร" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReviewDetailRoute,
});

function ReviewDetailRoute() {
  const { submissionId } = Route.useParams();
  return (
    <RoleGate roles={["admin"]}>
      <ReviewDetailPage submissionId={submissionId} />
    </RoleGate>
  );
}
