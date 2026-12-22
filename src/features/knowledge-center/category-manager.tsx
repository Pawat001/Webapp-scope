import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/app/queries";
import { ConfirmDialog, type ConfirmRequest } from "@/components/common/confirm-dialog";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { KnowledgeCategory, KnowledgeCategoryInput } from "@/domain/knowledge";
import { getService } from "@/services";

export function KnowledgeCategoryManager({
  open,
  categories,
  onClose,
  onChanged,
}: {
  open: boolean;
  categories: KnowledgeCategory[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    setEditingId(null);
    setName("");
    setDescription("");
    setSortOrder(String(categories.length));
    setTouched(false);
  }, [open, categories.length]);

  const reset = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setSortOrder(String(categories.length));
    setTouched(false);
  };

  const edit = (category: KnowledgeCategory) => {
    setEditingId(category.id);
    setName(category.name);
    setDescription(category.description);
    setSortOrder(String(category.sortOrder));
    setTouched(false);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    const order = Number(sortOrder);
    if (!name.trim() || !Number.isInteger(order) || order < 0) return;
    setBusy(true);
    const input: KnowledgeCategoryInput = {
      name: name.trim(),
      description: description.trim(),
      sortOrder: order,
    };
    try {
      if (editingId) {
        await getService().updateCategory(editingId, input);
        toast.success("บันทึกหมวดหมู่แล้ว");
      } else {
        await getService().createCategory(input);
        toast.success("เพิ่มหมวดหมู่แล้ว");
      }
      onChanged();
      reset();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = (category: KnowledgeCategory) => {
    setConfirm({
      title: "ลบหมวดหมู่นี้?",
      description: `หมวดหมู่ “${category.name}” จะถูกลบเมื่อไม่มีบทความอ้างอิง`,
      confirmLabel: "ลบหมวดหมู่",
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        setBusy(true);
        void getService()
          .deleteCategory(category.id)
          .then(() => {
            toast.success("ลบหมวดหมู่แล้ว");
            if (editingId === category.id) reset();
            onChanged();
          })
          .catch((error: unknown) => toast.error(errorMessage(error)))
          .finally(() => setBusy(false));
      },
    });
  };

  const orderValue = Number(sortOrder);
  return (
    <>
      <Dialog open={open} onOpenChange={(value) => !value && !busy && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>จัดการหมวดหมู่</DialogTitle>
            <DialogDescription>
              เรียงลำดับด้วยตัวเลขที่น้อยกว่าจะปรากฏก่อน หมวดหมู่ที่มีบทความอ้างอิงจะลบไม่ได้
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(15rem,0.9fr)]">
            <section className="space-y-3" aria-label="รายการหมวดหมู่">
              <h3 className="text-sm font-semibold">หมวดหมู่ทั้งหมด ({categories.length})</h3>
              {categories.length === 0 ? (
                <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                  ยังไม่มีหมวดหมู่
                </p>
              ) : (
                <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-md border">
                  {categories.map((category) => (
                    <li key={category.id} className="flex items-start gap-2 p-3">
                      <span className="tabular rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {category.sortOrder}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{category.name}</p>
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {category.description || "ไม่มีคำอธิบาย"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`แก้ไขหมวดหมู่ ${category.name}`}
                        disabled={busy}
                        onClick={() => edit(category)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        aria-label={`ลบหมวดหมู่ ${category.name}`}
                        disabled={busy}
                        onClick={() => remove(category)}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
              <h3 className="text-sm font-semibold">{editingId ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่"}</h3>
              <FormField
                label="ชื่อหมวดหมู่"
                required
                error={touched && !name.trim() ? "กรุณาระบุชื่อหมวดหมู่" : null}
              >
                {(control) => (
                  <Input
                    {...control}
                    value={name}
                    maxLength={100}
                    onChange={(event) => setName(event.target.value)}
                  />
                )}
              </FormField>
              <FormField label="คำอธิบาย">
                {(control) => (
                  <Textarea
                    {...control}
                    rows={3}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                )}
              </FormField>
              <FormField
                label="ลำดับการแสดงผล"
                required
                error={
                  touched && (!Number.isInteger(orderValue) || orderValue < 0)
                    ? "ลำดับต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"
                    : null
                }
              >
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    min={0}
                    step={1}
                    value={sortOrder}
                    onChange={(event) => setSortOrder(event.target.value)}
                  />
                )}
              </FormField>
              <DialogFooter className="flex-col gap-2 sm:flex-row">
                {editingId && (
                  <Button type="button" variant="outline" onClick={reset} disabled={busy}>
                    ยกเลิกการแก้ไข
                  </Button>
                )}
                <Button type="submit" disabled={busy}>
                  {editingId ? (
                    "บันทึกหมวดหมู่"
                  ) : (
                    <>
                      <Plus /> เพิ่มหมวดหมู่
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              ปิด
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
