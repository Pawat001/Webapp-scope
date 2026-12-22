import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { PeriodsPage } from "@/features/periods/periods-page";

export const Route = createFileRoute("/periods")({
  head: () => ({
    meta: [
      { title: "รอบและฉบับเกณฑ์ · ระบบประเมินภาระงาน" },
      { name: "description", content: "จัดการรอบการประเมินและฉบับของเกณฑ์การประเมินภาระงาน" },
      { property: "og:title", content: "รอบและฉบับเกณฑ์ · ระบบประเมินภาระงาน" },
      { property: "og:description", content: "จัดการรอบการประเมินและฉบับของเกณฑ์การประเมินภาระงาน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate roles={["admin"]}>
      <PeriodsPage />
    </RoleGate>
  ),
});
