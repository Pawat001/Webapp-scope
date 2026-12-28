import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { MyProfilePage } from "@/features/profile/my-profile-page";

export const Route = createFileRoute("/my-profile")({
  head: () => ({
    meta: [
      { title: "โปรไฟล์ของฉัน · ระบบประเมินภาระงาน" },
      { name: "description", content: "ดูข้อมูลบุคลากรของฉัน" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RoleGate roles={["personnel"]}>
      <MyProfilePage />
    </RoleGate>
  ),
});
