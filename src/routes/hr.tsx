import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { HrDashboardPage } from "@/features/hr/hr-dashboard-page";

export const Route = createFileRoute("/hr")({
  head: () => ({
    meta: [
      { title: "แดชบอร์ด HR · ระบบประเมินภาระงาน" },
      { name: "description", content: "ติดตามความคืบหน้าการส่งแบบประเมินระดับคณะสำหรับ HR" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RoleGate requireHr>
      <HrDashboardPage />
    </RoleGate>
  ),
});
