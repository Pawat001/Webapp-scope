import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RoleGate } from "@/components/common/page";
import { ReviewListPage } from "@/features/review/review-list-page";

export const Route = createFileRoute("/reviews/")({
  validateSearch: z.object({
    period: z.string().optional(),
    status: z.string().optional(),
    q: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "ตรวจประเมิน · ระบบประเมินภาระงาน" },
      { name: "description", content: "รายการแบบประเมินภาระงานที่ส่งเข้ามาและรอการตรวจ" },
      { property: "og:title", content: "ตรวจประเมิน · ระบบประเมินภาระงาน" },
      { property: "og:description", content: "รายการแบบประเมินภาระงานที่ส่งเข้ามาและรอการตรวจ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReviewsRoute,
});

function ReviewsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RoleGate roles={["admin"]}>
      <ReviewListPage
        search={search}
        onSearch={(patch) =>
          void navigate({
            to: ".",
            replace: true,
            search: (prev) => {
              const next = { ...prev, ...patch };
              return Object.fromEntries(
                Object.entries(next).filter(([, v]) => v !== undefined && v !== ""),
              );
            },
          })
        }
      />
    </RoleGate>
  );
}
