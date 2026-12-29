import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EmployeeProfile } from "@/domain/types";
import { ProfileDetails } from "@/features/profile/profile-details";

const profile: EmployeeProfile = {
  userId: "u_p1",
  employeeId: "EMP-SAMPLE-01",
  fullName: "บุคลากรตัวอย่าง 01",
  position: "อาจารย์ (ข้อมูลจำลอง)",
  facultyOrUnit: "หน่วยงานตัวอย่าง 01",
  facultyId: "fac_sci",
  facultyName: "คณะวิทยาศาสตร์ (ข้อมูลจำลอง)",
  branchId: "br_cs",
  branchName: "สาขาวิชาวิทยาการคอมพิวเตอร์ (ข้อมูลจำลอง)",
  personnelCategory: "academic",
  employmentType: "สายวิชาการ (ข้อมูลจำลอง)",
  startDate: "2020-01-01",
  employmentStatus: "ปฏิบัติงาน (ข้อมูลจำลอง)",
  email: "employee-01@example.test",
};

describe("Employee profile UI", () => {
  it("shows profile fields as read-only text without editing controls", () => {
    const { container } = render(<ProfileDetails profile={profile} title="ข้อมูลบุคลากรปัจจุบัน" />);

    expect(screen.getByText("EMP-SAMPLE-01")).toBeInTheDocument();
    expect(screen.getByText("บุคลากรตัวอย่าง 01")).toBeInTheDocument();
    expect(screen.getByText("คณะวิทยาศาสตร์ (ข้อมูลจำลอง)")).toBeInTheDocument();
    expect(screen.getByText("สาขาวิชาวิทยาการคอมพิวเตอร์ (ข้อมูลจำลอง)")).toBeInTheDocument();
    expect(screen.getByText("สายวิชาการ")).toBeInTheDocument();
    expect(screen.getByText("employee-01@example.test")).toBeInTheDocument();
    expect(container.querySelector("input, textarea, select, button")).toBeNull();
  });
});
