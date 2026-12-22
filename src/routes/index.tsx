import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/features/dashboard/dashboard-page";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ภาพรวม · ระบบประเมินภาระงานสายวิชาการ" },
      { name: "description", content: "ภาพรวมรอบการประเมิน ความคืบหน้าการส่งและการตรวจแบบประเมินภาระงานของบุคลากรสายวิชาการ" },
      { property: "og:title", content: "ภาพรวม · ระบบประเมินภาระงานสายวิชาการ" },
      { property: "og:description", content: "ภาพรวมรอบการประเมิน ความคืบหน้าการส่งและการตรวจแบบประเมินภาระงานของบุคลากรสายวิชาการ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardPage,
});
