import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/login-page";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "เข้าสู่ระบบ · ระบบประเมินบุคลากรสายวิชาการ" },
      { name: "description", content: "เข้าสู่ระบบประเมินภาระงานสายวิชาการ" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});
