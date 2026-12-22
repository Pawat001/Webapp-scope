import { Link } from "@tanstack/react-router";
import { ChevronsDownUp, ChevronsUpDown, ListTree, Lock, MousePointerClick, Plus, Search, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { usePeriods, useVersions } from "@/app/queries";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { EmptyState, ErrorState, LoadingBlock, PageHeader, SaveIndicator } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { descendantIds, moveSibling, numberingMap, sortedChildren } from "@/domain/tree";
import type { AssessmentNode, Id } from "@/domain/types";
import { useMediaQuery } from "@/hooks/use-media-query";
import { errorMessage } from "@/app/queries";
import { CriteriaTable } from "./criteria-table";
import { CriteriaTree, type DropZone } from "./criteria-tree";
import { MoveDialog } from "./move-dialog";
import type { NodeActionHandlers } from "./node-actions";
import { NodeEditor } from "./node-editor";
import { buildRows, isFiltering, type CriteriaFilters, type StatusFilter } from "./rows";
import { useCriteria } from "./use-criteria";

interface Props {
  versionParam: Id | undefined;
  onVersionChange: (versionId: Id) => void;
}

export function CriteriaPage({ versionParam, onVersionChange }: Props) {
  const versions = useVersions();
  const periods = usePeriods();
  const openPeriod = periods.data?.find((p) => p.status === "open");
  const versionId =
    versions.data?.find((v) => v.id === versionParam)?.id ?? openPeriod?.versionId ?? versions.data?.[0]?.id;
  const version = versions.data?.find((v) => v.id === versionId);
  const readOnly = version?.locked ?? true;

  const criteria = useCriteria(versionId);
  const nodes = criteria.nodes;

  const [view, setView] = useState<"tree" | "table">("tree");
  const [filters, setFilters] = useState<CriteriaFilters>({ search: "", category: "all", status: "active" });
  const [collapsed, setCollapsed] = useState<Set<Id>>(new Set());
  const [selectedId, setSelectedId] = useState<Id | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [moving, setMoving] = useState<AssessmentNode | null>(null);
  const wide = useMediaQuery("(min-width: 1280px)");

  const rows = useMemo(() => (nodes ? buildRows(nodes, filters, collapsed) : []), [nodes, filters, collapsed]);
  const numbers = useMemo(() => (nodes ? numberingMap(nodes) : new Map<Id, string>()), [nodes]);
  const selected = nodes?.find((n) => n.id === selectedId) ?? null;
  const roots = nodes ? sortedChildren(nodes, null).filter((n) => n.status === "active") : [];
  const filtering = isFiltering(filters);
  const archivedCount = nodes?.filter((n) => n.status === "archived").length ?? 0;

  const add = async (parentId: Id | null) => {
    const result = await criteria.addNode(parentId, parentId ? "เกณฑ์ใหม่" : "หมวดใหม่");
    if (!result) return;
    if (parentId) setCollapsed((current) => new Set([...current].filter((id) => id !== parentId)));
    setSelectedId(result.createdId);
    setFocusToken((n) => n + 1);
  };

  const handlers: NodeActionHandlers = {
    onAddChild: (node) => void add(node.id),
    onDuplicate: (node) => void criteria.duplicateNode(node.id).then((r) => r && setSelectedId(r.createdId)),
    onMoveBy: (node, direction) => {
      if (!nodes) return;
      const next = moveSibling(nodes, node.id, direction);
      const moved = next.find((n) => n.id === node.id);
      if (next !== nodes && moved) void criteria.moveNode(node.id, node.parentId, moved.order);
    },
    onMoveTo: setMoving,
    onArchive: (node) =>
      setConfirm({
        title: "เก็บเกณฑ์นี้เข้าคลัง?",
        description: `“${node.title}” และเกณฑ์ย่อยทั้งหมดจะไม่แสดงในแบบฟอร์มของบุคลากรอีก ข้อมูลภาระงานที่บันทึกไว้แล้วยังคงอยู่ครบ และท่านนำกลับมาใช้ได้ภายหลัง`,
        confirmLabel: "เก็บเข้าคลัง",
        onConfirm: () => void criteria.setStatus(node.id, "archived"),
      }),
    onRestore: (node) => void criteria.setStatus(node.id, "active"),
    onDelete: (node) => {
      if (!nodes) return;
      const ids = [node.id, ...descendantIds(nodes, node.id)];
      const used = ids.reduce((sum, id) => sum + (criteria.usage[id] ?? 0), 0);
      setConfirm(
        used > 0
          ? {
              title: "เกณฑ์นี้มีข้อมูลภาระงานอ้างอิงอยู่",
              description: `มีภาระงานที่บันทึกไว้ ${used} รายการภายใต้ “${node.title}” ระบบจึงไม่ลบถาวร แต่จะเก็บเข้าคลังแทนเพื่อรักษาประวัติการประเมิน`,
              confirmLabel: "เก็บเข้าคลังแทน",
              onConfirm: () =>
                void criteria.removeNode(node.id).then((r) => r && setSelectedId((id) => (id && ids.includes(id) ? null : id))),
            }
          : {
              title: "ลบเกณฑ์นี้?",
              description:
                ids.length > 1
                  ? `“${node.title}” และเกณฑ์ย่อยอีก ${ids.length - 1} รายการจะถูกลบถาวร ไม่สามารถกู้คืนได้`
                  : `“${node.title}” จะถูกลบถาวร ไม่สามารถกู้คืนได้`,
              confirmLabel: "ลบ",
              destructive: true,
              onConfirm: () =>
                void criteria.removeNode(node.id).then((r) => r && setSelectedId((id) => (id && ids.includes(id) ? null : id))),
            },
      );
    },
  };

  const drop = (draggedId: Id, target: AssessmentNode, zone: DropZone) => {
    if (!nodes) return;
    if (zone === "inside") {
      const count = sortedChildren(nodes, target.id).filter((n) => n.id !== draggedId).length;
      setCollapsed((current) => new Set([...current].filter((id) => id !== target.id)));
      void criteria.moveNode(draggedId, target.id, count);
      return;
    }
    const siblings = sortedChildren(nodes, target.parentId).filter((n) => n.id !== draggedId);
    const at = siblings.findIndex((n) => n.id === target.id);
    void criteria.moveNode(draggedId, target.parentId, zone === "before" ? at : at + 1);
  };

  if (versions.isLoading || periods.isLoading) return <LoadingBlock rows={8} />;
  if (versions.error) return <ErrorState message={errorMessage(versions.error)} onRetry={() => void versions.refetch()} />;

  const editor = selected && (
    <NodeEditor
      node={selected}
      number={numbers.get(selected.id) ?? ""}
      usageCount={criteria.usage[selected.id] ?? 0}
      readOnly={readOnly}
      focusToken={focusToken}
      onPatch={(patch) => criteria.patchNode(selected.id, patch)}
      onClose={() => setSelectedId(null)}
    />
  );

  return (
    <>
      <PageHeader
        title="เกณฑ์การประเมิน"
        description="กำหนดโครงสร้างเกณฑ์ ช่องข้อมูล คะแนน และเอกสารหลักฐาน แบบฟอร์มของบุคลากรจะสร้างจากข้อมูลนี้โดยอัตโนมัติ"
        actions={
          <>
            <SaveIndicator state={criteria.saveState} />
            <Button disabled={readOnly} onClick={() => void add(null)}>
              <Plus /> เพิ่มหมวดหลัก
            </Button>
          </>
        }
      />

      <div className="surface mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <label htmlFor="version" className="shrink-0 text-sm font-medium">ฉบับเกณฑ์</label>
          <Select value={versionId ?? ""} onValueChange={(id) => { setSelectedId(null); onVersionChange(id); }}>
            <SelectTrigger id="version" className="sm:w-80"><SelectValue placeholder="เลือกฉบับเกณฑ์" /></SelectTrigger>
            <SelectContent>
              {versions.data?.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.name}{v.locked ? " (ล็อกแล้ว)" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {version && (
            <p className="text-xs text-muted-foreground">
              {version.periods.length > 0 ? `ใช้กับ ${version.periods.map((p) => p.name).join(", ")}` : "ยังไม่ได้ใช้กับรอบการประเมินใด"}
            </p>
          )}
        </div>
        <Button variant="outline" asChild>
          <Link to="/periods">จัดการรอบและฉบับเกณฑ์</Link>
        </Button>
      </div>

      {version?.locked && (
        <div role="note" className="mb-4 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            เกณฑ์ฉบับนี้ถูกใช้ในรอบการประเมินที่ปิดแล้ว จึงเปิดให้ดูอย่างเดียวเพื่อรักษาผลการประเมินย้อนหลัง
            หากต้องการปรับเกณฑ์ ให้สร้างฉบับใหม่จากฉบับนี้ในหน้า “รอบและฉบับเกณฑ์”
          </p>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <section className="surface min-w-0 overflow-hidden" aria-label="รายการเกณฑ์">
          <div className="flex flex-col gap-3 border-b p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                placeholder="ค้นหาชื่อเกณฑ์หรือเลขข้อ"
                aria-label="ค้นหาเกณฑ์"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={filters.category} onValueChange={(category) => setFilters((f) => ({ ...f, category }))}>
                <SelectTrigger className="w-44" aria-label="กรองตามหมวด"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกหมวด</SelectItem>
                  {roots.map((r) => <SelectItem key={r.id} value={r.id}>{numbers.get(r.id)}. {r.title}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filters.status} onValueChange={(status) => setFilters((f) => ({ ...f, status: status as StatusFilter }))}>
                <SelectTrigger className="w-44" aria-label="กรองตามสถานะ"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">ที่ใช้งานอยู่</SelectItem>
                  <SelectItem value="archived">ที่เก็บเข้าคลัง ({archivedCount})</SelectItem>
                  <SelectItem value="all">ทั้งหมด</SelectItem>
                </SelectContent>
              </Select>
              <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "tree" | "table")} variant="outline" aria-label="รูปแบบการแสดงผล">
                <ToggleGroupItem value="tree" aria-label="มุมมองโครงสร้าง"><ListTree /> โครงสร้าง</ToggleGroupItem>
                <ToggleGroupItem value="table" aria-label="มุมมองตาราง"><Table2 /> ตาราง</ToggleGroupItem>
              </ToggleGroup>
              {view === "tree" && !filtering && (
                <>
                  <Button variant="ghost" size="icon" aria-label="ขยายทั้งหมด" title="ขยายทั้งหมด" onClick={() => setCollapsed(new Set())}><ChevronsUpDown /></Button>
                  <Button variant="ghost" size="icon" aria-label="ย่อทั้งหมด" title="ย่อทั้งหมด" onClick={() => setCollapsed(new Set(nodes?.map((n) => n.id)))}><ChevronsDownUp /></Button>
                </>
              )}
            </div>
          </div>

          {criteria.isLoading && <div className="p-4"><LoadingBlock /></div>}
          {criteria.error && <ErrorState message={errorMessage(criteria.error)} onRetry={() => void criteria.refetch()} />}
          {nodes && rows.length === 0 && (
            filtering ? (
              <EmptyState icon={Search} title="ไม่พบเกณฑ์ที่ตรงกับเงื่อนไข" description="ลองเปลี่ยนคำค้นหรือตัวกรอง" action={<Button variant="outline" onClick={() => setFilters({ search: "", category: "all", status: "active" })}>ล้างตัวกรอง</Button>} />
            ) : (
              <EmptyState icon={ListTree} title="ยังไม่มีเกณฑ์ในฉบับนี้" description="เริ่มจากการเพิ่มหมวดหลัก เช่น ภาระงานสอน แล้วเพิ่มเกณฑ์ย่อยภายใต้หมวดนั้น" action={<Button disabled={readOnly} onClick={() => void add(null)}><Plus /> เพิ่มหมวดหลัก</Button>} />
            )
          )}
          {nodes && rows.length > 0 && view === "tree" && (
            <CriteriaTree
              rows={rows}
              usage={criteria.usage}
              selectedId={selectedId}
              collapsed={collapsed}
              readOnly={readOnly}
              canDrag={!readOnly && !filtering}
              onSelect={setSelectedId}
              onToggle={(id) => setCollapsed((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; })}
              onDrop={drop}
              handlers={handlers}
            />
          )}
          {nodes && rows.length > 0 && view === "table" && (
            <CriteriaTable rows={rows} usage={criteria.usage} selectedId={selectedId} readOnly={readOnly} onSelect={setSelectedId} onRename={(id, title) => criteria.patchNode(id, { title })} handlers={handlers} />
          )}
          {nodes && rows.length > 0 && !readOnly && !filtering && view === "tree" && (
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">ลากแถวเพื่อจัดลำดับหรือย้ายไปไว้ใต้หัวข้ออื่น หรือใช้เมนู ⋯ ท้ายแถว</p>
          )}
        </section>

        {wide ? (
          <aside className="surface sticky top-20 hidden h-[calc(100vh-7rem)] min-w-0 overflow-hidden xl:block" aria-label="แก้ไขเกณฑ์">
            {editor || <EmptyState icon={MousePointerClick} title="เลือกเกณฑ์เพื่อดูหรือแก้ไข" description="คลิกที่เกณฑ์ทางซ้ายเพื่อกำหนดช่องข้อมูล คะแนน และเอกสารหลักฐาน" className="h-full justify-center" />}
          </aside>
        ) : (
          <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
            <SheetContent side="right" className="w-full p-0 sm:max-w-xl [&>button]:hidden">
              <SheetTitle className="sr-only">แก้ไขเกณฑ์</SheetTitle>
              {editor}
            </SheetContent>
          </Sheet>
        )}
      </div>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      <MoveDialog
        node={moving}
        nodes={nodes ?? []}
        onClose={() => setMoving(null)}
        onMove={(parentId) => {
          if (!moving || !nodes) return;
          const end = sortedChildren(nodes, parentId).length;
          void criteria.moveNode(moving.id, parentId, end);
          setMoving(null);
        }}
      />
    </>
  );
}
