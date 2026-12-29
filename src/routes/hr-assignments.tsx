import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { HrAssignmentsPage } from "@/features/hr/hr-assignments-page";

export const Route = createFileRoute("/hr-assignments")({
  head: () => ({
    meta: [
      { title: "จัดการสิทธิ์ HR · ระบบประเมินภาระงาน" },
      { name: "description", content: "มอบหมายและยกเลิกสิทธิ์ HR ประจำคณะ" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RoleGate roles={["admin"]}>
      <HrAssignmentsPage />
    </RoleGate>
  ),
});
