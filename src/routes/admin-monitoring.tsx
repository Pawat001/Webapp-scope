import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { AdminMonitoringPage } from "@/features/hr/admin-monitoring-page";

export const Route = createFileRoute("/admin-monitoring")({
  head: () => ({
    meta: [
      { title: "ติดตามผลทั้งมหาวิทยาลัย · ระบบประเมินภาระงาน" },
      { name: "description", content: "ภาพรวมความคืบหน้าการส่งแบบประเมินทุกคณะสำหรับผู้ดูแลระบบ" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RoleGate roles={["admin"]}>
      <AdminMonitoringPage />
    </RoleGate>
  ),
});
