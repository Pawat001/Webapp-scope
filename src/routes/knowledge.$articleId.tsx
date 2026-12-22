import { createFileRoute } from "@tanstack/react-router";
import { KnowledgeArticlePage } from "@/features/knowledge-center/knowledge-article-page";

export const Route = createFileRoute("/knowledge/$articleId")({
  head: () => ({
    meta: [{ title: "อ่านบทความ · ศูนย์คู่มือและประชาสัมพันธ์" }, { name: "robots", content: "noindex" }],
  }),
  component: KnowledgeArticleRoute,
});

function KnowledgeArticleRoute() {
  const { articleId } = Route.useParams();
  return <KnowledgeArticlePage articleId={articleId} />;
}
