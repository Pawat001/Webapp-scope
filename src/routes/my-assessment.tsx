import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RoleGate } from "@/components/common/page";
import { WorkloadPage } from "@/features/workload/workload-page";

export const Route = createFileRoute("/my-assessment")({
  validateSearch: z.object({ period: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "แบบประเมินของฉัน · ระบบประเมินภาระงาน" },
      { name: "description", content: "กรอกภาระงาน แนบเอกสารหลักฐาน และส่งแบบประเมินภาระงานประจำรอบ" },
      { property: "og:title", content: "แบบประเมินของฉัน · ระบบประเมินภาระงาน" },
      { property: "og:description", content: "กรอกภาระงาน แนบเอกสารหลักฐาน และส่งแบบประเมินภาระงานประจำรอบ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyAssessmentRoute,
});

function MyAssessmentRoute() {
  const { period } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RoleGate roles={["personnel"]}>
      <WorkloadPage periodParam={period} onPeriodChange={(id) => void navigate({ to: ".", search: { period: id } })} />
    </RoleGate>
  );
}
