/** Sample data for the prototype. Built on demand in the browser, never at module load. */
import { emptyNotes, emptyScoring, pendingReview } from "@/domain/factories";
import { computeEntryScore } from "@/domain/scoring";
import { cloneNodes } from "@/domain/tree";
import type {
  AssessmentField,
  AssessmentNode,
  Attachment,
  AuditEvent,
  AssessmentVersion,
  EntryReview,
  EntryScoreInput,
  EvaluationPeriod,
  EvidenceRequirement,
  FieldType,
  FieldValue,
  ReviewEvent,
  ScoringConfig,
  Submission,
  SubmissionStatus,
  User,
  WorkEntry,
} from "@/domain/types";
import { migrateMockDb, validateMockDb, type MockDb, type MockDbV1 } from "./migrations";

const V1 = "ver_2569";
const V2 = "ver_2570";

function field(
  id: string,
  type: FieldType,
  label: string,
  extra: Partial<AssessmentField> = {},
  options: string[] = [],
): AssessmentField {
  return {
    id,
    type,
    label,
    description: "",
    placeholder: "",
    helpText: "",
    required: false,
    visible: true,
    defaultValue: "",
    options: options.map((text, i) => ({ id: `${id}_o${i + 1}`, label: text })),
    min: null,
    max: null,
    maxLength: null,
    ...extra,
  };
}

function evidence(
  id: string,
  label: string,
  extra: Partial<EvidenceRequirement> = {},
): EvidenceRequirement {
  return {
    id,
    label,
    description: "",
    required: true,
    multiple: true,
    accept: ["pdf", "image"],
    maxSizeMb: 10,
    ...extra,
  };
}

function scoring(extra: Partial<ScoringConfig>): ScoringConfig {
  return { ...emptyScoring(), ...extra };
}

function node(
  id: string,
  parentId: string | null,
  order: number,
  title: string,
  extra: Partial<AssessmentNode> = {},
): AssessmentNode {
  return {
    id,
    versionId: V2,
    parentId,
    order,
    title,
    description: "",
    status: "active",
    acceptsEntries: false,
    allowMultipleEntries: true,
    fields: [],
    scoring: emptyScoring(),
    evidence: [],
    evidenceInstructions: "",
    notes: emptyNotes(),
    ...extra,
  };
}

function buildNodes(): AssessmentNode[] {
  return [
    node("n_teach", null, 0, "ภาระงานสอน", {
      description: "งานสอนในหลักสูตรของมหาวิทยาลัย รวมถึงการพัฒนาการสอนและการเป็นที่ปรึกษา",
      scoring: scoring({ cap: 60 }),
    }),
    node("n_teach_course", "n_teach", 0, "การสอนรายวิชา", {
      acceptsEntries: true,
      description: "รายวิชาที่รับผิดชอบสอนในรอบการประเมิน",
      fields: [
        field("f_course_code", "text", "รหัสวิชา", {
          required: true,
          placeholder: "เช่น 01418231",
          maxLength: 12,
        }),
        field("f_course_name", "text", "ชื่อรายวิชา", { required: true }),
        field("f_course_level", "select", "ระดับการศึกษา", { required: true }, [
          "ปริญญาตรี",
          "บัณฑิตศึกษา",
        ]),
        field("f_course_credit", "number", "จำนวนหน่วยกิตที่สอน", {
          required: true,
          min: 0.5,
          max: 6,
          helpText: "กรอกเฉพาะหน่วยกิตในส่วนที่ท่านสอนจริง",
        }),
        field("f_course_students", "number", "จำนวนนักศึกษา", { min: 1 }),
      ],
      scoring: scoring({
        mode: "options",
        multiplierFieldId: "f_course_credit",
        options: [
          {
            id: "so_course_solo",
            label: "สอนคนเดียวทั้งรายวิชา",
            score: 2,
            description: "2 คะแนนต่อหน่วยกิต",
          },
          {
            id: "so_course_team",
            label: "สอนร่วมกับอาจารย์ท่านอื่น",
            score: 1,
            description: "1 คะแนนต่อหน่วยกิต",
          },
        ],
        conditions: "คะแนน = คะแนนตามลักษณะการสอน × จำนวนหน่วยกิตที่สอน",
      }),
      evidence: [
        evidence("ev_course_tqf", "มคอ.3 หรือประมวลรายวิชา", { accept: ["pdf", "word"] }),
        evidence("ev_course_table", "ตารางสอน", { required: false }),
      ],
      evidenceInstructions: "แนบเอกสารที่ระบุชื่อผู้สอนและจำนวนหน่วยกิตอย่างชัดเจน",
      notes: { ...emptyNotes(), instructions: "เพิ่มหนึ่งรายการต่อหนึ่งรายวิชา" },
    }),
    node("n_teach_dev", "n_teach", 1, "การพัฒนาการสอน"),
    node("n_teach_material", "n_teach_dev", 0, "เอกสารและสื่อการสอน", {
      scoring: scoring({ cap: 15 }),
    }),
    node("n_teach_doc", "n_teach_material", 0, "เอกสารประกอบการสอน", {
      acceptsEntries: true,
      fields: [
        field("f_doc_title", "text", "ชื่อเอกสาร", { required: true }),
        field("f_doc_course", "text", "รายวิชาที่ใช้", { required: true }),
        field("f_doc_pages", "number", "จำนวนหน้า", { min: 1 }),
      ],
      scoring: scoring({
        mode: "options",
        options: [
          {
            id: "so_doc_new",
            label: "จัดทำใหม่ทั้งรายวิชา",
            score: 5,
            description: "ครอบคลุมเนื้อหาทั้งรายวิชา",
          },
          {
            id: "so_doc_rev",
            label: "ปรับปรุงจากฉบับเดิม",
            score: 2,
            description: "ปรับปรุงเนื้อหาไม่น้อยกว่าร้อยละ 30",
          },
        ],
      }),
      evidence: [
        evidence("ev_doc_file", "ไฟล์เอกสารประกอบการสอน", { accept: ["pdf"], maxSizeMb: 20 }),
      ],
      notes: { ...emptyNotes(), validity: "นับเฉพาะเอกสารที่จัดทำภายในรอบการประเมิน" },
    }),
    node("n_teach_media", "n_teach_material", 1, "สื่อการเรียนรู้ออนไลน์", {
      acceptsEntries: true,
      fields: [
        field("f_media_title", "text", "ชื่อสื่อ", { required: true }),
        field("f_media_type", "multiselect", "ประเภทสื่อ", {}, [
          "วิดีโอ",
          "บทเรียนออนไลน์",
          "แบบฝึกหัดออนไลน์",
          "อื่น ๆ",
        ]),
        field("f_media_url", "url", "ลิงก์สำหรับเข้าดู", { required: true, placeholder: "https://" }),
        field("f_media_cover", "image", "ภาพหน้าจอสื่อ"),
      ],
      scoring: scoring({
        mode: "manual",
        min: 0,
        max: 5,
        conditions: "ประเมินตนเองตามความสมบูรณ์ของสื่อ ผู้ตรวจอาจปรับคะแนนได้",
      }),
    }),
    node("n_teach_self", "n_teach_dev", 1, "การพัฒนาตนเองด้านการสอน", {
      acceptsEntries: true,
      fields: [
        field("f_train_name", "text", "ชื่อหลักสูตรอบรม", { required: true }),
        field("f_train_org", "text", "หน่วยงานที่จัด"),
        field("f_train_dates", "daterange", "ช่วงวันที่อบรม", { required: true }),
        field("f_train_hours", "number", "จำนวนชั่วโมงอบรม", { required: true, min: 1 }),
      ],
      scoring: scoring({
        mode: "range",
        sourceFieldId: "f_train_hours",
        ranges: [
          { id: "sr_train_1", from: 6, to: 11, score: 1, label: "6–11 ชั่วโมง" },
          { id: "sr_train_2", from: 12, to: 29, score: 2, label: "12–29 ชั่วโมง" },
          { id: "sr_train_3", from: 30, to: 9999, score: 3, label: "30 ชั่วโมงขึ้นไป" },
        ],
        cap: 6,
      }),
      evidence: [evidence("ev_train_cert", "ใบประกาศนียบัตรหรือหลักฐานการเข้าอบรม")],
    }),
    node("n_teach_advise", "n_teach", 2, "การเป็นอาจารย์ที่ปรึกษาวิทยานิพนธ์", {
      acceptsEntries: true,
      fields: [
        field("f_adv_student", "text", "ชื่อนักศึกษา", { required: true }),
        field("f_adv_level", "radio", "ระดับ", { required: true }, ["ปริญญาโท", "ปริญญาเอก"]),
        field("f_adv_title", "textarea", "ชื่อวิทยานิพนธ์", { required: true }),
      ],
      scoring: scoring({ mode: "contributor", mainScore: 3, coScore: 1.5 }),
      evidence: [evidence("ev_adv_order", "คำสั่งแต่งตั้งอาจารย์ที่ปรึกษา", { multiple: false })],
    }),
    node("n_research", null, 1, "ภาระงานวิจัยและงานวิชาการ", {
      description: "ผลงานวิจัย ผลงานตีพิมพ์ และโครงการวิจัยที่ได้รับทุน",
    }),
    node("n_research_pub", "n_research", 0, "ผลงานตีพิมพ์เผยแพร่", {
      acceptsEntries: true,
      fields: [
        field("f_pub_title", "textarea", "ชื่อบทความ", { required: true }),
        field("f_pub_journal", "text", "ชื่อวารสารหรือการประชุม", { required: true }),
        field("f_pub_db", "select", "ฐานข้อมูล", { required: true }, [
          "Scopus",
          "Web of Science",
          "TCI กลุ่ม 1",
          "TCI กลุ่ม 2",
        ]),
        field("f_pub_date", "date", "วันที่ตีพิมพ์", { required: true }),
        field("f_pub_doi", "url", "ลิงก์บทความ (DOI)", { placeholder: "https://doi.org/..." }),
      ],
      scoring: scoring({
        mode: "options",
        options: [
          {
            id: "so_pub_int_main",
            label: "ระดับนานาชาติ – ผู้ประพันธ์หลัก",
            score: 20,
            description: "ผู้ประพันธ์อันดับแรกหรือผู้ประพันธ์บรรณกิจ",
          },
          { id: "so_pub_int_co", label: "ระดับนานาชาติ – ผู้ร่วม", score: 10, description: "" },
          { id: "so_pub_nat_main", label: "ระดับชาติ – ผู้ประพันธ์หลัก", score: 10, description: "" },
          { id: "so_pub_nat_co", label: "ระดับชาติ – ผู้ร่วม", score: 5, description: "" },
        ],
      }),
      evidence: [
        evidence("ev_pub_first", "หน้าแรกของบทความ", { accept: ["pdf"] }),
        evidence("ev_pub_index", "หลักฐานการอยู่ในฐานข้อมูล", { required: false }),
      ],
      evidenceInstructions: "หน้าแรกต้องแสดงชื่อผู้ประพันธ์และชื่อวารสาร",
      notes: {
        ...emptyNotes(),
        conditions: "นับเฉพาะบทความที่ตีพิมพ์แล้วหรือได้รับการตอบรับอย่างเป็นทางการ",
        validity: "ตีพิมพ์ภายในรอบการประเมิน",
      },
    }),
    node("n_research_project", "n_research", 1, "โครงการวิจัยที่ได้รับทุน", {
      acceptsEntries: true,
      fields: [
        field("f_prj_name", "textarea", "ชื่อโครงการ", { required: true }),
        field("f_prj_fund", "text", "แหล่งทุน", { required: true }),
        field("f_prj_budget", "number", "งบประมาณ (บาท)", { min: 0 }),
        field("f_prj_dates", "daterange", "ระยะเวลาโครงการ", { required: true }),
        field("f_prj_external", "checkbox", "เป็นทุนจากแหล่งทุนภายนอกมหาวิทยาลัย"),
      ],
      scoring: scoring({ mode: "contributor", mainScore: 10, coScore: 5 }),
      evidence: [evidence("ev_prj_contract", "สัญญารับทุนหรือหนังสืออนุมัติโครงการ", { accept: ["pdf"] })],
    }),
    node("n_service", null, 2, "ภาระงานบริการวิชาการ", { scoring: scoring({ cap: 20 }) }),
    node("n_service_speaker", "n_service", 0, "วิทยากรหรือที่ปรึกษาทางวิชาการ", {
      acceptsEntries: true,
      fields: [
        field("f_spk_org", "text", "หน่วยงานที่เชิญ", { required: true }),
        field("f_spk_topic", "text", "หัวข้อ", { required: true }),
        field("f_spk_date", "date", "วันที่", { required: true }),
        field("f_spk_hours", "number", "จำนวนชั่วโมง", { min: 1 }),
        field("f_spk_note", "notes", "หมายเหตุเพิ่มเติม"),
      ],
      scoring: scoring({
        mode: "manual",
        min: 0,
        max: 5,
        conditions: "1 คะแนนต่อ 3 ชั่วโมง สูงสุด 5 คะแนนต่อรายการ",
      }),
      evidence: [evidence("ev_spk_letter", "หนังสือเชิญ")],
    }),
    node("n_service_committee", "n_service", 1, "กรรมการวิชาการภายนอกมหาวิทยาลัย", {
      acceptsEntries: true,
      fields: [
        field("f_com_name", "text", "ชื่อคณะกรรมการ", { required: true }),
        field("f_com_org", "text", "หน่วยงาน", { required: true }),
      ],
      scoring: scoring({
        mode: "options",
        options: [
          { id: "so_com_nat", label: "ระดับชาติ", score: 3, description: "" },
          { id: "so_com_local", label: "ระดับหน่วยงานหรือท้องถิ่น", score: 1, description: "" },
        ],
      }),
      evidence: [evidence("ev_com_order", "คำสั่งแต่งตั้ง", { multiple: false })],
    }),
    node("n_culture", null, 3, "ภาระงานทำนุบำรุงศิลปวัฒนธรรมและกิจกรรมอื่น", {
      scoring: scoring({ cap: 5 }),
    }),
    node("n_culture_event", "n_culture", 0, "การเข้าร่วมกิจกรรมของมหาวิทยาลัย", {
      acceptsEntries: true,
      fields: [
        field("f_evt_name", "text", "ชื่อกิจกรรม", { required: true }),
        field("f_evt_date", "date", "วันที่จัด", { required: true }),
      ],
      scoring: scoring({
        mode: "options",
        options: [
          { id: "so_evt_host", label: "กรรมการหรือผู้จัดกิจกรรม", score: 2, description: "" },
          { id: "so_evt_join", label: "ผู้เข้าร่วมกิจกรรม", score: 0.5, description: "" },
        ],
      }),
      evidence: [
        evidence("ev_evt_photo", "ภาพถ่ายหรือรายชื่อผู้เข้าร่วม", {
          required: false,
          accept: ["image", "pdf"],
        }),
      ],
    }),
    node("n_portfolio", null, 4, "แฟ้มสะสมผลงาน", {
      acceptsEntries: true,
      allowMultipleEntries: false,
      description: "สรุปผลงานเด่นประจำรอบการประเมิน (ไม่คิดคะแนน)",
      fields: [
        field("f_port_summary", "textarea", "สรุปผลงานเด่น", { required: true, maxLength: 2000 }),
        field("f_port_files", "files", "ไฟล์แฟ้มสะสมผลงาน"),
      ],
    }),
  ];
}

function sampleImage(title: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="#ffffff"/><rect x="40" y="40" width="720" height="920" fill="none" stroke="#7c3aed" stroke-width="4"/><text x="400" y="180" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#3b0764">เอกสารตัวอย่าง</text><text x="400" y="250" font-family="sans-serif" font-size="26" text-anchor="middle" fill="#4b5563">${title}</text><g fill="#e5e7eb">${Array.from({ length: 14 }, (_, i) => `<rect x="110" y="${330 + i * 40}" width="${i % 3 === 2 ? 380 : 580}" height="14" rx="7"/>`).join("")}</g><text x="400" y="930" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#9ca3af">ไฟล์จำลองสำหรับต้นแบบระบบ</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildLegacySeedV1(now: number = Date.now()): MockDbV1 {
  const ago = (hours: number) => new Date(now - hours * 3600_000).toISOString();

  const users: User[] = [
    {
      id: "u_admin",
      name: "ผศ.ดร.กัญญา ศรีสุข",
      email: "kanya.s@university.example",
      role: "admin",
      department: "งานบริหารทรัพยากรบุคคล",
      position: "ผู้ช่วยคณบดี",
    },
    {
      id: "u_rev",
      name: "รศ.ดร.สมชาย วัฒนกุล",
      email: "somchai.w@university.example",
      role: "admin",
      department: "ภาควิชาวิทยาการคอมพิวเตอร์",
      position: "หัวหน้าภาควิชา",
    },
    {
      id: "u_p1",
      name: "อ.ดร.ปิยะ ธนากร",
      email: "piya.t@university.example",
      role: "personnel",
      department: "ภาควิชาวิทยาการคอมพิวเตอร์",
      position: "อาจารย์",
    },
    {
      id: "u_p2",
      name: "ผศ.ดร.นภัสสร อินทรวงศ์",
      email: "napatsorn.i@university.example",
      role: "personnel",
      department: "ภาควิชาวิทยาการคอมพิวเตอร์",
      position: "ผู้ช่วยศาสตราจารย์",
    },
    {
      id: "u_p3",
      name: "อ.ดร.ธีรภัทร จันทร์หอม",
      email: "theeraphat.c@university.example",
      role: "personnel",
      department: "ภาควิชาคณิตศาสตร์",
      position: "อาจารย์",
    },
    {
      id: "u_p4",
      name: "ผศ.วราภรณ์ สุขเกษม",
      email: "waraporn.s@university.example",
      role: "personnel",
      department: "ภาควิชาสถิติ",
      position: "ผู้ช่วยศาสตราจารย์",
    },
    {
      id: "u_p5",
      name: "รศ.ดร.อนันต์ พงษ์ไพบูลย์",
      email: "anan.p@university.example",
      role: "personnel",
      department: "ภาควิชาคณิตศาสตร์",
      position: "รองศาสตราจารย์",
    },
    {
      id: "u_p6",
      name: "อ.ศิริพร แก้วมณี",
      email: "siriporn.k@university.example",
      role: "personnel",
      department: "ภาควิชาสถิติ",
      position: "อาจารย์",
    },
    {
      id: "u_p7",
      name: "อ.ดร.กิตติพงษ์ วงศ์วิศวะ",
      email: "kittipong.w@university.example",
      role: "personnel",
      department: "สาขาวิชาวิศวกรรมคอมพิวเตอร์",
      position: "อาจารย์",
    },
    {
      id: "u_p8",
      name: "ผศ.ดร.มาลินี เทคโนโลยี",
      email: "malinee.t@university.example",
      role: "personnel",
      department: "สาขาวิชาวิศวกรรมคอมพิวเตอร์",
      position: "ผู้ช่วยศาสตราจารย์",
    },
    {
      id: "u_p9",
      name: "นายธนกร สนับสนุน",
      email: "thanakorn.s@university.example",
      role: "personnel",
      department: "สาขาวิชาวิศวกรรมคอมพิวเตอร์",
      position: "เจ้าหน้าที่สนับสนุน",
    },
  ];

  const versions: AssessmentVersion[] = [
    {
      id: V1,
      name: "เกณฑ์ภาระงาน ฉบับปี 2569",
      note: "ใช้กับรอบการประเมินปีงบประมาณ 2569",
      createdAt: ago(24 * 420),
      basedOnVersionId: null,
    },
    {
      id: V2,
      name: "เกณฑ์ภาระงาน ฉบับปี 2570",
      note: "ปรับคะแนนผลงานตีพิมพ์ระดับนานาชาติ และเพิ่มสื่อการเรียนรู้ออนไลน์",
      createdAt: ago(24 * 90),
      basedOnVersionId: V1,
    },
  ];

  const current = buildNodes();
  // The previous version: same structure with fresh ids, before this year's changes.
  const previous = cloneNodes(
    current.filter((n) => n.id !== "n_teach_media"),
    (() => {
      const ids = current.filter((n) => n.id !== "n_teach_media").map((n) => `v1_${n.id}`);
      let i = 0;
      return () => ids[i++] ?? `v1_extra_${i}`;
    })(),
    { versionId: V1 },
  ).nodes.map((n) =>
    n.id === "v1_n_research_pub"
      ? {
          ...n,
          scoring: {
            ...n.scoring,
            options: n.scoring.options.map((o) =>
              o.id === "so_pub_int_main" ? { ...o, score: 15 } : o,
            ),
          },
        }
      : n,
  );
  const nodes = [...previous, ...current];
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const periods: Array<Omit<EvaluationPeriod, "eligiblePersonnelCategories">> = [
    {
      id: "per_2569_2",
      name: "รอบที่ 2 ปีงบประมาณ 2569",
      startDate: "2026-04-01",
      endDate: "2026-09-30",
      status: "closed",
      versionId: V1,
      publishedAt: null,
      publishedBy: null,
    },
    {
      id: "per_2570_1",
      name: "รอบที่ 1 ปีงบประมาณ 2570",
      startDate: "2026-10-01",
      endDate: "2027-03-31",
      status: "open",
      versionId: V2,
      publishedAt: null,
      publishedBy: null,
    },
    {
      id: "per_2570_2",
      name: "รอบที่ 2 ปีงบประมาณ 2570",
      startDate: "2027-04-01",
      endDate: "2027-09-30",
      status: "upcoming",
      versionId: V2,
      publishedAt: null,
      publishedBy: null,
    },
    {
      id: "per_2570_sample",
      name: "รอบตัวอย่างที่เผยแพร่ ปีงบประมาณ 2569",
      startDate: "2025-10-01",
      endDate: "2026-03-31",
      status: "closed",
      versionId: V2,
      publishedAt: null,
      publishedBy: null,
    },
  ];

  const submission = (
    id: string,
    periodId: string,
    versionId: string,
    userId: string,
    status: SubmissionStatus,
    hours: number,
  ): Submission => ({
    id,
    periodId,
    versionId,
    userId,
    status,
    submittedAt: status === "draft" ? null : ago(hours + 6),
    updatedAt: ago(hours),
  });

  const submissions: Submission[] = [
    submission("sub_p1", "per_2570_1", V2, "u_p1", "draft", 3),
    submission("sub_p2", "per_2570_1", V2, "u_p2", "submitted", 20),
    submission("sub_p3", "per_2570_1", V2, "u_p3", "under_review", 30),
    submission("sub_p4", "per_2570_1", V2, "u_p4", "revision_required", 50),
    submission("sub_p5", "per_2570_1", V2, "u_p5", "approved", 120),
    submission("sub_p1_old", "per_2569_2", V1, "u_p1", "approved", 24 * 80),
    submission("sub_p7", "per_2570_1", V2, "u_p7", "resubmitted", 20),
    submission("sub_p8", "per_2570_1", V2, "u_p8", "rejected", 70),
    submission("sub_p7_sample", "per_2570_sample", V2, "u_p7", "approved", 24 * 400),
  ];

  let attachmentSeq = 0;
  const file = (slotId: string, name: string, description = ""): Attachment => ({
    id: `att_seed_${++attachmentSeq}`,
    slotId,
    name,
    size: 180_000 + attachmentSeq * 13_337,
    mime: "image/svg+xml",
    description,
    inlineUrl: sampleImage(name),
    uploadedAt: ago(60),
  });

  let entrySeq = 0;
  const entry = (
    submissionId: string,
    nodeId: string,
    values: Record<string, FieldValue>,
    input: Partial<EntryScoreInput>,
    attachments: Attachment[],
    review: Partial<EntryReview> = {},
  ): WorkEntry => {
    const target = byId.get(nodeId);
    if (!target) throw new Error(`Seed node missing: ${nodeId}`);
    const scoreInput: EntryScoreInput = {
      optionId: null,
      contributorRole: null,
      manual: null,
      ...input,
    };
    return {
      id: `ent_seed_${++entrySeq}`,
      submissionId,
      nodeId,
      values,
      scoreInput,
      proposedScore: computeEntryScore(target.scoring, { values, scoreInput }),
      note: "",
      attachments,
      review: { ...pendingReview(), ...review },
      createdAt: ago(200),
      updatedAt: ago(40),
    };
  };
  const ok = (score: number | null = null, comment = ""): Partial<EntryReview> => ({
    decision: "approved",
    approvedScore: score,
    comment,
    reviewerId: "u_rev",
    decidedAt: ago(100),
  });

  const course = (
    sub: string,
    code: string,
    name: string,
    credit: number,
    opt: string,
    review?: Partial<EntryReview>,
    prefix = "",
  ) =>
    entry(
      sub,
      `${prefix}n_teach_course`,
      {
        f_course_code: code,
        f_course_name: name,
        f_course_level: "f_course_level_o1",
        f_course_credit: credit,
        f_course_students: 45,
      },
      { optionId: opt },
      [file("ev_course_tqf", `มคอ3_${code}.svg`)],
      review,
    );
  const pub = (
    sub: string,
    title: string,
    opt: string,
    review?: Partial<EntryReview>,
    prefix = "",
  ) =>
    entry(
      sub,
      `${prefix}n_research_pub`,
      {
        f_pub_title: title,
        f_pub_journal: "Journal of Applied Computing",
        f_pub_db: "f_pub_db_o1",
        f_pub_date: "2026-11-12",
        f_pub_doi: "https://doi.org/10.1000/example",
      },
      { optionId: opt },
      [file("ev_pub_first", "หน้าแรกบทความ.svg", "หน้าแรกแสดงรายชื่อผู้ประพันธ์")],
      review,
    );

  const entries: WorkEntry[] = [
    // u_p1 — draft in progress (one entry still incomplete)
    course("sub_p1", "01418231", "โครงสร้างข้อมูลและขั้นตอนวิธี", 3, "so_course_solo"),
    entry(
      "sub_p1",
      "n_teach_self",
      {
        f_train_name: "การออกแบบการเรียนรู้เชิงรุก",
        f_train_org: "สำนักพัฒนาคุณภาพการศึกษา",
        f_train_hours: 12,
      },
      {},
      [],
    ),
    // u_p2 — submitted
    course("sub_p2", "01418332", "ระบบฐานข้อมูล", 3, "so_course_solo"),
    course("sub_p2", "01418441", "การเรียนรู้ของเครื่อง", 1.5, "so_course_team"),
    pub("sub_p2", "Graph-based anomaly detection for campus networks", "so_pub_int_main"),
    entry(
      "sub_p2",
      "n_service_speaker",
      {
        f_spk_org: "สำนักงานเขตพื้นที่การศึกษา",
        f_spk_topic: "ปัญญาประดิษฐ์ในห้องเรียน",
        f_spk_date: "2026-11-20",
        f_spk_hours: 6,
      },
      { manual: 2 },
      [file("ev_spk_letter", "หนังสือเชิญวิทยากร.svg")],
    ),
    // u_p3 — under review
    course("sub_p3", "01417111", "แคลคูลัส 1", 3, "so_course_solo", ok()),
    entry(
      "sub_p3",
      "n_teach_doc",
      { f_doc_title: "เอกสารประกอบการสอนแคลคูลัส 1", f_doc_course: "01417111", f_doc_pages: 180 },
      { optionId: "so_doc_new" },
      [file("ev_doc_file", "เอกสารประกอบการสอน.svg")],
    ),
    entry(
      "sub_p3",
      "n_research_project",
      {
        f_prj_name: "แบบจำลองคณิตศาสตร์สำหรับพยากรณ์ปริมาณน้ำ",
        f_prj_fund: "สำนักงานการวิจัยแห่งชาติ",
        f_prj_budget: 850000,
        f_prj_dates: { from: "2026-10-01", to: "2027-09-30" },
        f_prj_external: true,
      },
      { contributorRole: "main" },
      [file("ev_prj_contract", "สัญญารับทุน.svg")],
    ),
    // u_p4 — revision required
    course("sub_p4", "01422111", "หลักสถิติ", 3, "so_course_solo", ok()),
    pub("sub_p4", "Bayesian estimation of small-area survey data", "so_pub_int_main", {
      decision: "revision",
      comment: "หลักฐานที่แนบไม่แสดงชื่อวารสาร กรุณาแนบหน้าแรกของบทความฉบับตีพิมพ์",
      reviewerId: "u_rev",
      decidedAt: ago(50),
    }),
    // u_p5 — approved, with one score adjusted by the reviewer
    course("sub_p5", "01417322", "พีชคณิตเชิงเส้น", 3, "so_course_solo", ok()),
    pub("sub_p5", "Spectral methods for sparse matrices", "so_pub_int_main", ok()),
    entry(
      "sub_p5",
      "n_service_speaker",
      {
        f_spk_org: "สมาคมคณิตศาสตร์แห่งประเทศไทย",
        f_spk_topic: "คณิตศาสตร์กับวิทยาการข้อมูล",
        f_spk_date: "2026-10-18",
        f_spk_hours: 6,
      },
      { manual: 4 },
      [file("ev_spk_letter", "หนังสือเชิญ.svg")],
      ok(2, "บรรยาย 6 ชั่วโมง คิดเป็น 2 คะแนนตามเกณฑ์"),
    ),
    // u_p1 — previous round, assessed against the older criteria version
    course("sub_p1_old", "01418231", "โครงสร้างข้อมูลและขั้นตอนวิธี", 3, "so_course_solo", ok(), "v1_"),
    pub("sub_p1_old", "Efficient indexing for time-series stores", "so_pub_int_main", ok(), "v1_"),
    // Engineering faculty samples — resubmitted, rejected, and published scenarios
    course("sub_p7", "01429111", "การเขียนโปรแกรมวิศวกรรม", 3, "so_course_solo"),
    course("sub_p8", "01429221", "ระบบฝังตัว", 3, "so_course_solo"),
    course("sub_p7_sample", "01429111", "การเขียนโปรแกรมวิศวกรรม", 3, "so_course_solo", ok()),
  ];

  const event = (
    id: string,
    extra: Partial<ReviewEvent> & Pick<ReviewEvent, "submissionId" | "actorId" | "kind" | "at">,
  ): ReviewEvent => ({
    id,
    entryId: null,
    fromStatus: null,
    toStatus: null,
    decision: null,
    previousScore: null,
    newScore: null,
    comment: "",
    ...extra,
  });
  const reviewEvents: ReviewEvent[] = [
    event("rev_seed_1", {
      submissionId: "sub_p2",
      actorId: "u_p2",
      kind: "status",
      fromStatus: "draft",
      toStatus: "submitted",
      at: ago(26),
    }),
    event("rev_seed_2", {
      submissionId: "sub_p3",
      actorId: "u_p3",
      kind: "status",
      fromStatus: "draft",
      toStatus: "submitted",
      at: ago(40),
    }),
    event("rev_seed_3", {
      submissionId: "sub_p3",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "submitted",
      toStatus: "under_review",
      at: ago(31),
    }),
    event("rev_seed_4", {
      submissionId: "sub_p4",
      actorId: "u_p4",
      kind: "status",
      fromStatus: "draft",
      toStatus: "submitted",
      at: ago(70),
    }),
    event("rev_seed_5", {
      submissionId: "sub_p4",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "submitted",
      toStatus: "under_review",
      at: ago(56),
    }),
    event("rev_seed_6", {
      submissionId: "sub_p4",
      actorId: "u_rev",
      kind: "entry_decision",
      entryId: "ent_seed_11",
      decision: "revision",
      comment: "หลักฐานที่แนบไม่แสดงชื่อวารสาร กรุณาแนบหน้าแรกของบทความฉบับตีพิมพ์",
      at: ago(51),
    }),
    event("rev_seed_7", {
      submissionId: "sub_p4",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "under_review",
      toStatus: "revision_required",
      comment: "กรุณาแก้ไขรายการผลงานตีพิมพ์ตามหมายเหตุ",
      at: ago(50),
    }),
    event("rev_seed_8", {
      submissionId: "sub_p5",
      actorId: "u_p5",
      kind: "status",
      fromStatus: "draft",
      toStatus: "submitted",
      at: ago(140),
    }),
    event("rev_seed_9", {
      submissionId: "sub_p5",
      actorId: "u_rev",
      kind: "score_adjusted",
      entryId: "ent_seed_14",
      previousScore: 4,
      newScore: 2,
      comment: "บรรยาย 6 ชั่วโมง คิดเป็น 2 คะแนนตามเกณฑ์",
      at: ago(122),
    }),
    event("rev_seed_10", {
      submissionId: "sub_p5",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "under_review",
      toStatus: "approved",
      comment: "ตรวจสอบครบถ้วน",
      at: ago(120),
    }),
    event("rev_seed_11", {
      submissionId: "sub_p7",
      actorId: "u_p7",
      kind: "status",
      fromStatus: "revision_required",
      toStatus: "resubmitted",
      at: ago(20),
    }),
    event("rev_seed_12", {
      submissionId: "sub_p8",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "under_review",
      toStatus: "rejected",
      at: ago(70),
    }),
    event("rev_seed_13", {
      submissionId: "sub_p7_sample",
      actorId: "u_rev",
      kind: "status",
      fromStatus: "under_review",
      toStatus: "approved",
      at: ago(24 * 400),
    }),
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: "aud_seed_1",
      actorId: "u_p1",
      area: "submission",
      message: "บันทึกร่างแบบประเมิน",
      at: ago(3),
    },
    { id: "aud_seed_2", actorId: "u_p2", area: "submission", message: "ส่งแบบประเมิน", at: ago(26) },
    {
      id: "aud_seed_3",
      actorId: "u_rev",
      area: "review",
      message: "เริ่มตรวจแบบประเมินของ อ.ดร.ธีรภัทร จันทร์หอม",
      at: ago(31),
    },
    {
      id: "aud_seed_4",
      actorId: "u_rev",
      area: "review",
      message: "ขอให้ ผศ.วราภรณ์ สุขเกษม แก้ไขแบบประเมิน",
      at: ago(50),
    },
    {
      id: "aud_seed_5",
      actorId: "u_rev",
      area: "review",
      message: "อนุมัติแบบประเมินของ รศ.ดร.อนันต์ พงษ์ไพบูลย์",
      at: ago(120),
    },
    {
      id: "aud_seed_6",
      actorId: "u_admin",
      area: "period",
      message: "เปิดรอบการประเมิน รอบที่ 1 ปีงบประมาณ 2570",
      at: ago(24 * 70),
    },
    {
      id: "aud_seed_7",
      actorId: "u_admin",
      area: "criteria",
      message: "สร้างเกณฑ์ภาระงาน ฉบับปี 2570",
      at: ago(24 * 90),
    },
  ];

  return {
    schema: 1,
    users,
    periods,
    versions,
    nodes,
    submissions,
    entries,
    reviewEvents,
    auditEvents,
  };
}

export function buildSeed(now: number = Date.now()): MockDb {
  const db = migrateMockDb(buildLegacySeedV1(now));
  const faculty = db.faculties.find((item) => item.id === "fac_eng");
  const branch = db.branches.find((item) => item.id === "br_ce");
  if (!faculty || !branch) throw new Error("Seed engineering organization is missing");
  for (const [userId, personnelCategory] of [
    ["u_p7", "academic"],
    ["u_p8", "academic"],
    ["u_p9", "support"],
  ] as const) {
    const profile = db.employeeProfiles.find((item) => item.userId === userId);
    if (!profile) throw new Error(`Seed employee profile is missing: ${userId}`);
    Object.assign(profile, {
      facultyId: faculty.id,
      facultyName: faculty.name,
      branchId: branch.id,
      branchName: branch.name,
      personnelCategory,
      employmentType:
        personnelCategory === "academic"
          ? "สายวิชาการ (ข้อมูลจำลอง)"
          : "สายสนับสนุน (ข้อมูลจำลอง)",
    });
  }
  const samplePeriod = db.periods.find((period) => period.id === "per_2570_sample");
  if (!samplePeriod) throw new Error("Seed published period is missing");
  Object.assign(samplePeriod, {
    eligiblePersonnelCategories: ["academic", "support"],
    publishedAt: new Date(now - 24 * 3600_000).toISOString(),
    publishedBy: "u_admin",
  });
  for (const submission of db.submissions.filter((item) =>
    ["u_p7", "u_p8"].includes(item.userId),
  )) {
    const profile = db.employeeProfiles.find((item) => item.userId === submission.userId);
    if (!profile) throw new Error(`Seed employee profile is missing: ${submission.userId}`);
    submission.assessmentProfileSnapshot = {
      position: profile.position,
      facultyOrUnit: profile.facultyOrUnit,
      facultyId: profile.facultyId,
      facultyName: profile.facultyName,
      branchId: profile.branchId,
      branchName: profile.branchName,
      personnelCategory: profile.personnelCategory,
    };
  }
  db.periodRosters.push({
    id: "ros_seed_sample",
    periodId: samplePeriod.id,
    status: "confirmed",
    generatedAt: new Date(now - 3 * 24 * 3600_000).toISOString(),
    generatedBy: "u_admin",
    confirmedAt: new Date(now - 2 * 24 * 3600_000).toISOString(),
    confirmedBy: "u_admin",
    entries: ["u_p7", "u_p8", "u_p9"].map((userId) => {
      const profile = db.employeeProfiles.find((item) => item.userId === userId);
      if (!profile) throw new Error(`Seed employee profile is missing: ${userId}`);
      return {
        userId,
        employeeId: profile.employeeId,
        fullName: profile.fullName,
        facultyId: profile.facultyId,
        facultyName: profile.facultyName,
        branchId: profile.branchId,
        branchName: profile.branchName,
        personnelCategory: profile.personnelCategory,
        included: true,
        source: "auto",
        adjustmentReason: "",
        adjustedBy: null,
        adjustedAt: null,
      };
    }),
  });
  db.hrAssignments.push({
    id: "hr_seed_1",
    userId: "u_p2",
    facultyId: "fac_sci",
    assignedBy: "u_admin",
    assignedAt: new Date(now - 24 * 60 * 3600_000).toISOString(),
    status: "active",
    revokedBy: null,
    revokedAt: null,
  });
  validateMockDb(db);
  return db;
}
