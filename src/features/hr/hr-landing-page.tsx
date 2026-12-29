import { Building2, ShieldCheck } from "lucide-react";
import { useSession } from "@/app/session";
import { EmptyState, PageHeader, SectionCard } from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/domain/format";

export function HrLandingPage() {
  const { hrScope } = useSession();

  return (
    <div className="space-y-6">
      <PageHeader
        title="ขอบเขตการกำกับดูแล HR ประจำคณะ"
        description="แสดงคณะที่ท่านได้รับมอบหมายสิทธิ์ HR สำหรับติดตามข้อมูลบุคลากรสายวิชาการ"
      />

      <SectionCard
        title="คณะในความรับผิดชอบของท่าน"
        description="สิทธิ์ HR ใช้เพื่อการติดตามข้อมูลระดับคณะเท่านั้น ไม่รวมการให้คะแนน การตรวจหลักฐาน หรือการเผยแพร่ผล"
      >
        <div className="p-5">
          {hrScope.faculties.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="ไม่พบขอบเขตคณะที่ได้รับมอบหมาย"
              description="ติดต่อผู้ดูแลระบบส่วนกลางเพื่อขอมอบสิทธิ์ HR ประจำคณะ"
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {hrScope.faculties.map((faculty) => {
                const assignment = hrScope.assignments.find(
                  (item) => item.facultyId === faculty.id,
                );
                return (
                  <li
                    key={faculty.id}
                    className="flex items-start gap-3 rounded-md border bg-card p-4"
                  >
                    <Building2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{faculty.name}</p>
                        <Badge variant="outline">{faculty.code}</Badge>
                      </div>
                      {assignment && (
                        <p className="text-xs text-muted-foreground">
                          ได้รับสิทธิ์เมื่อ {formatDate(assignment.assignedAt)}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
