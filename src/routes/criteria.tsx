import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RoleGate } from "@/components/common/page";
import { CriteriaPage } from "@/features/criteria/criteria-page";

export const Route = createFileRoute("/criteria")({
  validateSearch: z.object({ version: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "เกณฑ์การประเมิน · ระบบประเมินภาระงาน" },
      { name: "description", content: "กำหนดโครงสร้างเกณฑ์ ช่องข้อมูล คะแนน และเอกสารหลักฐานของการประเมินภาระงาน" },
      { property: "og:title", content: "เกณฑ์การประเมิน · ระบบประเมินภาระงาน" },
      { property: "og:description", content: "กำหนดโครงสร้างเกณฑ์ ช่องข้อมูล คะแนน และเอกสารหลักฐานของการประเมินภาระงาน" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CriteriaRoute,
});

function CriteriaRoute() {
  const { version } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RoleGate roles={["admin"]}>
      <CriteriaPage versionParam={version} onVersionChange={(id) => void navigate({ to: ".", search: { version: id } })} />
    </RoleGate>
  );
}
