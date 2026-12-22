<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Frontend only: no backend, database, auth or cloud code; a separate team builds the API. Why: owner's scope.
- Screens reach data only through `getService()` (`src/services/index.ts`); never import `src/services/mock/*` from UI. Why: the mock must be swappable for HTTP.
- Business rules (hierarchy, scoring, validation, workflow) live in `src/domain` as pure functions with tests in `src/test`. Why: shared by UI, mock and future adapters.
- Criteria, fields, scores and evidence are data (`AssessmentNode`); never hardcode one in a component. Why: admins change criteria without code.
- Review writes go to `WorkEntry.review` + `ReviewEvent`; never mutate submitted values or `proposedScore`. Why: history must stay reproducible.
- Routes stay thin (URL state + `RoleGate`), feature code in `src/features/<area>`. API changes update `docs/API_PROPOSAL.md`.
- UI text is Thai; code, comments and docs are English.
