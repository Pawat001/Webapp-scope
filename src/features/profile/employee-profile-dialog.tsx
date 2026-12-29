import { useQuery } from "@tanstack/react-query";
import { ErrorState, LoadingBlock } from "@/components/common/page";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage } from "@/app/queries";
import { ProfileDetails } from "@/features/profile/profile-details";
import { getService } from "@/services";
import type { Id } from "@/domain/types";

export function EmployeeProfileDialog({
  submissionId,
  open,
  onOpenChange,
}: {
  submissionId: Id;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const profile = useQuery({
    queryKey: ["submission-owner-profile", submissionId],
    queryFn: () => getService().getSubmissionOwnerProfile(submissionId),
    enabled: open,
    retry: false,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>โปรไฟล์ผู้ส่งแบบประเมิน</DialogTitle>
          <DialogDescription>ข้อมูลปัจจุบันและข้อมูลที่บันทึกไว้ ณ วันที่ส่งแบบประเมิน</DialogDescription>
        </DialogHeader>
        {profile.isPending ? (
          <LoadingBlock rows={8} />
        ) : profile.error ? (
          <ErrorState
            message={errorMessage(profile.error)}
            onRetry={() => void profile.refetch()}
          />
        ) : (
          <div className="space-y-4">
            <ProfileDetails profile={profile.data.profile} title="ข้อมูลบุคลากรปัจจุบัน" />
            <section className="surface overflow-hidden" aria-label="ข้อมูล ณ รอบประเมิน">
              <h2 className="border-b px-5 py-3.5 text-sm font-semibold">
                ข้อมูล ณ รอบประเมิน (Snapshot)
              </h2>
              {profile.data.assessmentProfileSnapshot ? (
                <dl className="grid gap-x-6 sm:grid-cols-2">
                  <div className="border-b px-5 py-3">
                    <dt className="text-xs text-muted-foreground">ตำแหน่ง ณ วันที่ส่ง</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {profile.data.assessmentProfileSnapshot.position}
                    </dd>
                  </div>
                  <div className="border-b px-5 py-3">
                    <dt className="text-xs text-muted-foreground">คณะ/หน่วยงาน ณ วันที่ส่ง</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {profile.data.assessmentProfileSnapshot.facultyName ??
                        profile.data.assessmentProfileSnapshot.facultyOrUnit}
                    </dd>
                  </div>
                  <div className="border-b px-5 py-3 sm:border-b-0">
                    <dt className="text-xs text-muted-foreground">สาขา/ภาควิชา ณ วันที่ส่ง</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {profile.data.assessmentProfileSnapshot.branchName ?? "-"}
                    </dd>
                  </div>
                  <div className="px-5 py-3">
                    <dt className="text-xs text-muted-foreground">กลุ่มบุคลากร ณ วันที่ส่ง</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {profile.data.assessmentProfileSnapshot.personnelCategory === "support"
                        ? "สายสนับสนุน"
                        : profile.data.assessmentProfileSnapshot.personnelCategory === "academic"
                          ? "สายวิชาการ"
                          : "-"}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="px-5 py-4 text-sm text-muted-foreground">
                  ไม่มีข้อมูล Snapshot สำหรับแบบประเมินนี้
                </p>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
