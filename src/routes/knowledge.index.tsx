import { createFileRoute } from "@tanstack/react-router";
import { KnowledgePage } from "@/features/knowledge-center/knowledge-page";

export const Route = createFileRoute("/knowledge/")({
  head: () => ({
    meta: [
      { title: "ศูนย์คู่มือและประชาสัมพันธ์ · ระบบประเมินภาระงาน" },
      {
        name: "description",
        content: "ข่าว คู่มือ หลักเกณฑ์ และเอกสารสำหรับบุคลากร",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: KnowledgePage,
});
