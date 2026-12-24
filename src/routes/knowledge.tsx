import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/knowledge")({
  component: KnowledgeLayoutRoute,
});

function KnowledgeLayoutRoute() {
  return <Outlet />;
}
