import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/common/page";
import { PersonnelResultsPage } from "@/features/results/personnel-results-page";

export const Route = createFileRoute("/my-results")({
  component: () => (
    <RoleGate roles={["personnel"]}>
      <PersonnelResultsPage />
    </RoleGate>
  ),
});
