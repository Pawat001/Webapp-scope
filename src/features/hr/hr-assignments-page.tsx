import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ShieldCheck, ShieldOff, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
} from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/app/queries";
import { formatDate } from "@/domain/format";
import type { HrFacultyAssignment } from "@/domain/types";
import { ROLE_LABEL } from "@/domain/workflow";
import { getService } from "@/services";

export function HrAssignmentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>("");
  const [revokeTarget, setRevokeTarget] = useState<HrFacultyAssignment | null>(null);

  const users = useQuery({
    queryKey: ["users"],
    queryFn: () => getService().listUsers(),
  });
  const faculties = useQuery({
    queryKey: ["faculties"],
    queryFn: () => getService().listFaculties(),
  });
  const assignments = useQuery({
    queryKey: ["hr-assignments"],
    queryFn: () => getService().listHrAssignments(),
  });

  const assignMutation = useMutation({
    mutationFn: (input: { userId: string; facultyId: string }) =>
      getService().assignHrFaculty(input),
    onSuccess: async () => {
      toast.success("มอบสิทธิ์ HR ประจำคณะเรียบร้อยแล้ว");
      setSelectedFacultyId("");
      await queryClient.invalidateQueries({ queryKey: ["hr-assignments"] });
      await queryClient.invalidateQueries({ queryKey: ["hr-scope"] });
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (assignmentId: string) => getService().revokeHrFaculty(assignmentId),
    onSuccess: async () => {
      toast.success("ยกเลิกสิทธิ์ HR เรียบร้อยแล้ว");
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["hr-assignments"] });
      await queryClient.invalidateQueries({ queryKey: ["hr-scope"] });
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });

  const usersById = useMemo(
    () => new Map((users.data ?? []).map((user) => [user.id, user])),
    [users.data],
  );
  const facultiesById = useMemo(
    () => new Map((faculties.data ?? []).map((faculty) => [faculty.id, faculty])),
    [faculties.data],
  );

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = users.data ?? [];
    if (!query) return list;
    return list.filter(
      (user) =>
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.department.toLowerCase().includes(query),
    );
  }, [users.data, search]);

  const activeAssignments = useMemo(
    () => (assignments.data ?? []).filter((item) => item.status === "active"),
    [assignments.data],
  );

  const isLoading = users.isPending || faculties.isPending || assignments.isPending;
  const loadError = users.error ?? faculties.error ?? assignments.error;

  const selectedUser = selectedUserId ? usersById.get(selectedUserId) : undefined;
  const revokeUser = revokeTarget ? usersById.get(revokeTarget.userId) : undefined;
  const revokeFaculty = revokeTarget ? facultiesById.get(revokeTarget.facultyId) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="จัดการสิทธิ์ HR ประจำคณะ"
        description="กำหนดและยกเลิกสิทธิ์ผู้ตรวจติดตามข้อมูลสายวิชาการระดับคณะ (Admin เท่านั้น)"
      />

      {isLoading ? (
        <LoadingBlock rows={6} />
      ) : loadError ? (
        <ErrorState
          message={errorMessage(loadError)}
          onRetry={() => {
            void users.refetch();
            void faculties.refetch();
            void assignments.refetch();
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard
            title="มอบสิทธิ์ HR ประจำคณะ"
            description="ค้นหาผู้ใช้ที่มีอยู่ เลือกคณะที่รับผิดชอบ และยืนยันการมอบสิทธิ์"
          >
            <div className="space-y-4 p-5">
              <div className="space-y-2">
                <Label htmlFor="hr-user-search">ค้นหาผู้ใช้</Label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    id="hr-user-search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="ค้นหาด้วยชื่อ อีเมล หรือหน่วยงาน"
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="max-h-56 divide-y overflow-y-auto rounded-md border">
                {filteredUsers.length === 0 ? (
                  <p className="px-3 py-4 text-center text-sm text-muted-foreground">
                    ไม่พบผู้ใช้ที่ตรงกับคำค้นหา
                  </p>
                ) : (
                  filteredUsers.map((user) => {
                    const selected = user.id === selectedUserId;
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => setSelectedUserId(user.id)}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors ${
                          selected ? "bg-primary-soft/60 font-medium" : "hover:bg-muted/50"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{user.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {user.email} · {user.department}
                          </p>
                        </div>
                        <Badge variant="outline">{ROLE_LABEL[user.role]}</Badge>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="hr-faculty-select">คณะที่มอบหมาย</Label>
                <Select value={selectedFacultyId} onValueChange={setSelectedFacultyId}>
                  <SelectTrigger id="hr-faculty-select">
                    <SelectValue placeholder="เลือกคณะ" />
                  </SelectTrigger>
                  <SelectContent>
                    {(faculties.data ?? []).map((faculty) => (
                      <SelectItem key={faculty.id} value={faculty.id}>
                        {faculty.code} — {faculty.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  {selectedUser ? `ผู้ใช้ที่เลือก: ${selectedUser.name}` : "กรุณาเลือกผู้ใช้จากรายการด้านบน"}
                </p>
                <Button
                  type="button"
                  disabled={!selectedUserId || !selectedFacultyId || assignMutation.isPending}
                  onClick={() =>
                    assignMutation.mutate({
                      userId: selectedUserId,
                      facultyId: selectedFacultyId,
                    })
                  }
                >
                  <UserPlus className="size-4" aria-hidden />
                  {assignMutation.isPending ? "กำลังบันทึก…" : "มอบสิทธิ์ HR"}
                </Button>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="สิทธิ์ HR ที่ใช้งานอยู่"
            description="ผู้ใช้ 1 คนสามารถถือสิทธิ์ HR ได้หลายคณะ โดยไม่กระทบสิทธิ์บุคลากรเดิม"
          >
            <div className="p-5">
              {activeAssignments.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="ยังไม่มีผู้ได้รับสิทธิ์ HR"
                  description="เลือกผู้ใช้และคณะจากแบบฟอร์มด้านซ้ายเพื่อมอบสิทธิ์"
                />
              ) : (
                <ul className="divide-y rounded-md border">
                  {activeAssignments.map((assignment) => {
                    const user = usersById.get(assignment.userId);
                    const faculty = facultiesById.get(assignment.facultyId);
                    return (
                      <li
                        key={assignment.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium">{user?.name ?? assignment.userId}</p>
                            <Badge variant="secondary">
                              {faculty ? `${faculty.code} · ${faculty.name}` : assignment.facultyId}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {user?.email ?? "-"} · มอบสิทธิ์เมื่อ {formatDate(assignment.assignedAt)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setRevokeTarget(assignment)}
                        >
                          <ShieldOff className="size-4" aria-hidden />
                          ยกเลิกสิทธิ์
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </SectionCard>
        </div>
      )}

      <ConfirmDialog
        request={
          revokeTarget
            ? {
                title: "ยืนยันการยกเลิกสิทธิ์ HR",
                description: `ต้องการยกเลิกสิทธิ์ HR ประจำ${revokeFaculty?.name ?? "คณะ"} ของ ${revokeUser?.name ?? "ผู้ใช้นี้"} หรือไม่? สิทธิ์บุคลากรเดิมของบัญชีนี้จะยังคงอยู่ตามปกติ`,
                confirmLabel: "ยืนยันการยกเลิกสิทธิ์",
                destructive: true,
                onConfirm: () => revokeMutation.mutate(revokeTarget.id),
              }
            : null
        }
        onClose={() => {
          if (!revokeMutation.isPending) setRevokeTarget(null);
        }}
      />
    </div>
  );
}
