import { formatDate } from "@/domain/format";
import type { EmployeeProfile, PersonnelCategory } from "@/domain/types";

function formatPersonnelCategory(category: PersonnelCategory): string {
  return category === "support" ? "สายสนับสนุน" : "สายวิชาการ";
}

const PROFILE_FIELDS: Array<{ label: string; value: (profile: EmployeeProfile) => string }> = [
  { label: "รหัสบุคลากร", value: (profile) => profile.employeeId },
  { label: "ชื่อ-นามสกุล", value: (profile) => profile.fullName },
  { label: "ตำแหน่ง", value: (profile) => profile.position },
  { label: "คณะ", value: (profile) => profile.facultyName ?? profile.facultyOrUnit },
  { label: "สาขา/ภาควิชา", value: (profile) => profile.branchName ?? "-" },
  { label: "กลุ่มบุคลากร", value: (profile) => formatPersonnelCategory(profile.personnelCategory) },
  { label: "ประเภทการจ้าง", value: (profile) => profile.employmentType },
  { label: "วันเริ่มปฏิบัติงาน", value: (profile) => formatDate(profile.startDate) },
  { label: "สถานะการทำงาน", value: (profile) => profile.employmentStatus },
  { label: "อีเมล", value: (profile) => profile.email },
];

export function ProfileDetails({ profile, title }: { profile: EmployeeProfile; title: string }) {
  return (
    <section className="surface overflow-hidden" aria-label={title}>
      <h2 className="border-b px-5 py-3.5 text-sm font-semibold">{title}</h2>
      <dl className="grid gap-x-6 sm:grid-cols-2">
        {PROFILE_FIELDS.map(({ label, value }) => (
          <div key={label} className="border-b px-5 py-3 last:border-b-0 sm:even:border-b-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-sm font-medium">{value(profile)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
