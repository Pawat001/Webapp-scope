import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { HrLandingPage } from "@/features/hr/hr-landing-page";

export const Route = createFileRoute("/hr")({
  head: () => ({
    meta: [
      { title: "ขอบเขต HR · ระบบประเมินภาระงาน" },
      { name: "description", content: "ขอบเขตคณะที่ได้รับมอบหมายสิทธิ์ HR" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RoleGate requireHr>
      <HrLandingPage />
    </RoleGate>
  ),
});
