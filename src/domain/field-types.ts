import type { FieldType } from "./types";

export const FIELD_TYPES: { type: FieldType; label: string; hint: string }[] = [
  { type: "text", label: "ข้อความสั้น", hint: "ข้อความบรรทัดเดียว" },
  { type: "textarea", label: "ข้อความยาว", hint: "ข้อความหลายบรรทัด" },
  { type: "number", label: "ตัวเลข", hint: "ชั่วโมง หน่วยกิต จำนวน" },
  { type: "score", label: "คะแนน", hint: "จำนวนคะแนน" },
  { type: "select", label: "รายการเลือก (Dropdown)", hint: "เลือกหนึ่งรายการ" },
  { type: "multiselect", label: "เลือกได้หลายรายการ", hint: "เลือกได้มากกว่าหนึ่ง" },
  { type: "radio", label: "ปุ่มตัวเลือก (Radio)", hint: "เลือกหนึ่ง เห็นทุกตัวเลือก" },
  { type: "checkbox", label: "ช่องทำเครื่องหมาย", hint: "ใช่ หรือ ไม่ใช่" },
  { type: "date", label: "วันที่", hint: "วันที่เดียว" },
  { type: "daterange", label: "ช่วงวันที่", hint: "วันเริ่มต้นและวันสิ้นสุด" },
  { type: "url", label: "ลิงก์ (URL)", hint: "ที่อยู่เว็บไซต์" },
  { type: "file", label: "แนบไฟล์", hint: "ไฟล์เดียว" },
  { type: "files", label: "แนบหลายไฟล์", hint: "หลายไฟล์" },
  { type: "image", label: "แนบรูปภาพ", hint: "รูปภาพหนึ่งรูป" },
  { type: "notes", label: "หมายเหตุ", hint: "ข้อความเพิ่มเติมจากบุคลากร" },
];

export function fieldTypeLabel(type: FieldType): string {
  return FIELD_TYPES.find((f) => f.type === type)?.label ?? type;
}

export function hasOptions(type: FieldType): boolean {
  return type === "select" || type === "multiselect" || type === "radio";
}

export function hasNumericLimits(type: FieldType): boolean {
  return type === "number" || type === "score";
}

export function hasTextLimits(type: FieldType): boolean {
  return type === "text" || type === "textarea" || type === "notes";
}
