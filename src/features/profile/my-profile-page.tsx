import { useQuery } from "@tanstack/react-query";
import { ErrorState, LoadingBlock, PageHeader } from "@/components/common/page";
import { ProfileDetails } from "@/features/profile/profile-details";
import { getService } from "@/services";
import { errorMessage } from "@/app/queries";

export function MyProfilePage() {
  const profile = useQuery({
    queryKey: ["my-employee-profile"],
    queryFn: () => getService().getMyEmployeeProfile(),
    retry: false,
  });

  return (
    <>
      <PageHeader title="โปรไฟล์ของฉัน" description="ข้อมูลบุคลากรจากข้อมูลตัวอย่าง แสดงเพื่อการอ้างอิงเท่านั้น" />
      {profile.isPending ? (
        <LoadingBlock rows={8} />
      ) : profile.error ? (
        <ErrorState message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      ) : (
        <ProfileDetails profile={profile.data} title="ข้อมูลบุคลากรปัจจุบัน" />
      )}
    </>
  );
}
