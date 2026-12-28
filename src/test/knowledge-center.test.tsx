import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRoute,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthService, getService, resetPrototypeData } from "@/services";
import type {
  KnowledgeAttachment,
  KnowledgeCoverImage,
  KnowledgeRichTextDocument,
} from "@/domain/knowledge";
import { AppShell } from "@/app/app-shell";
import { KnowledgeArticlePage } from "@/features/knowledge-center/knowledge-article-page";
import { KnowledgePage } from "@/features/knowledge-center/knowledge-page";

vi.setConfig({ testTimeout: 15_000 });

const testRootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => {
    const { queryClient } = testRootRoute.useRouteContext();
    return (
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <Outlet />
        </AppShell>
      </QueryClientProvider>
    );
  },
});

function TestArticleRoute() {
  const { articleId } = testArticleRoute.useParams();
  return <KnowledgeArticlePage articleId={articleId} />;
}

const testLandingRoute = createRoute({
  getParentRoute: () => testRootRoute,
  path: "/knowledge",
  component: KnowledgePage,
});
const testArticleRoute = createRoute({
  getParentRoute: () => testRootRoute,
  path: "/knowledge/$articleId",
  component: TestArticleRoute,
});
const testRouteTree = testRootRoute.addChildren([testLandingRoute, testArticleRoute]);

function renderApp(path = "/knowledge") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    routeTree: testRouteTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return { ...render(<RouterProvider router={router} />), router };
}

function installLocalStorage() {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, String(value)),
  };
  Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
}

async function signIn(username: "admin" | "personnel1") {
  await getAuthService().signIn({
    username,
    password: username === "admin" ? "admin123" : "personnel123",
  });
}

async function seedCategoryAndArticle(
  status: "draft" | "published" | "archived",
  richTextContent?: KnowledgeRichTextDocument,
) {
  const category = await getService().createCategory({
    name: "คู่มือ",
    description: "คู่มือสำหรับบุคลากร",
    sortOrder: 0,
  });
  const article = await getService().createArticle({
    title: `บทความ ${status}`,
    type: "guide",
    categoryId: category.id,
    richTextContent: richTextContent ?? {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "เนื้อหาที่เผยแพร่" }] }],
    },
    isFeatured: false,
  });
  if (status === "published") await getService().publishArticle(article.id);
  if (status === "archived") await getService().archiveArticle(article.id);
  return { category, article };
}

function knowledgeAttachment(articleId: string, file: File, id = file.name): KnowledgeAttachment {
  return {
    id,
    articleId,
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    blobKey: `knowledge:${id}`,
    uploadedAt: new Date().toISOString(),
    uploadedBy: "u_admin",
  };
}

beforeEach(async () => {
  installLocalStorage();
  class TestResizeObserver implements ResizeObserver {
    constructor(_callback: ResizeObserverCallback) {}
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  window.localStorage.clear();
  await signIn("admin");
  await resetPrototypeData();
  await getAuthService().signOut();
});

afterEach(async () => {
  cleanup();
  await getAuthService().signOut();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Knowledge Center UI", () => {
  it("creates a draft and attaches multiple queued files without leaving the editor", async () => {
    await signIn("admin");
    await getService().createCategory({
      name: "ไฟล์แนบ",
      description: "",
      sortOrder: 0,
    });
    const service = getService();
    const uploaded: KnowledgeAttachment[] = [];
    vi.spyOn(service, "addKnowledgeAttachment").mockImplementation(async (articleId, file) => {
      const attachment = knowledgeAttachment(articleId, file);
      uploaded.push(attachment);
      return attachment;
    });
    vi.spyOn(service, "listKnowledgeAttachments").mockImplementation(async (articleId) =>
      uploaded.filter((item) => item.articleId === articleId),
    );
    renderApp();

    fireEvent.click((await screen.findAllByRole("button", { name: /สร้างบทความ/ }))[0]!);
    const dialog = await screen.findByRole("dialog", { name: "สร้างบทความ" });
    fireEvent.change(within(dialog).getAllByRole("textbox")[0]!, {
      target: { value: "บทความพร้อมไฟล์" },
    });
    const queuedFiles = [
      new File(["guide"], "guide.pdf", { type: "application/pdf" }),
      new File(["form"], "form.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    ];
    const fileInput = dialog.querySelector<HTMLInputElement>('input[type="file"][multiple]');
    if (!fileInput) throw new Error("article attachment input missing");
    fireEvent.change(fileInput, { target: { files: queuedFiles } });

    expect(await within(dialog).findByText("guide.pdf")).toBeInTheDocument();
    expect(within(dialog).getByText("form.docx")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกเป็นร่าง" }));

    await screen.findByRole("link", { name: "บทความพร้อมไฟล์" });
    const created = (await getService().listArticles()).find(
      (item) => item.title === "บทความพร้อมไฟล์",
    );
    expect(created?.status).toBe("draft");
    expect(await service.listKnowledgeAttachments(created!.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fileName: "guide.pdf" }),
        expect.objectContaining({ fileName: "form.docx" }),
      ]),
    );
  });

  it("adds files in the editor without replacing existing attachments", async () => {
    await signIn("admin");
    const { article } = await seedCategoryAndArticle("draft");
    const service = getService();
    const existingFile = new File(["original"], "original.pdf", { type: "application/pdf" });
    const attachments = [knowledgeAttachment(article.id, existingFile, "existing-original")];
    vi.spyOn(service, "listKnowledgeAttachments").mockImplementation(async (articleId) =>
      attachments.filter((item) => item.articleId === articleId),
    );
    vi.spyOn(service, "addKnowledgeAttachment").mockImplementation(async (articleId, file) => {
      const attachment = knowledgeAttachment(articleId, file, `added-${file.name}`);
      attachments.push(attachment);
      return attachment;
    });
    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: `แก้ไข ${article.title}` }));
    const dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    await within(dialog).findByText("original.pdf");
    fireEvent.click(within(dialog).getByRole("button", { name: "เพิ่มไฟล์แนบ" }));
    const fileInput = dialog.querySelector<HTMLInputElement>('input[type="file"][multiple]');
    if (!fileInput) throw new Error("article attachment input missing");
    fireEvent.change(fileInput, {
      target: { files: [new File(["added"], "added.pdf", { type: "application/pdf" })] },
    });

    await waitFor(async () => {
      const current = await service.listKnowledgeAttachments(article.id);
      expect(current.map((item) => item.id)).toContain("existing-original");
      expect(current.map((item) => item.fileName)).toEqual(
        expect.arrayContaining(["original.pdf", "added.pdf"]),
      );
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกการแก้ไข" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await service.listKnowledgeAttachments(article.id)).toHaveLength(2);
  });

  it("removes an existing attachment directly from the editor", async () => {
    await signIn("admin");
    const { article } = await seedCategoryAndArticle("draft");
    const service = getService();
    let attachments = [
      knowledgeAttachment(
        article.id,
        new File(["remove"], "remove.pdf", { type: "application/pdf" }),
        "remove-file",
      ),
    ];
    vi.spyOn(service, "listKnowledgeAttachments").mockImplementation(async (articleId) =>
      attachments.filter((item) => item.articleId === articleId),
    );
    vi.spyOn(service, "removeKnowledgeAttachment").mockImplementation(async (_articleId, id) => {
      attachments = attachments.filter((item) => item.id !== id);
    });
    renderApp();

    fireEvent.click(await screen.findByRole("button", { name: `แก้ไข ${article.title}` }));
    const dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    await within(dialog).findByText("remove.pdf");
    fireEvent.click(within(dialog).getByRole("button", { name: "นำไฟล์ remove.pdf ออก" }));
    const confirm = await screen.findByRole("alertdialog", { name: "นำไฟล์แนบออกจากบทความ?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "นำไฟล์ออก" }));

    await waitFor(async () => {
      expect(await service.listKnowledgeAttachments(article.id)).toHaveLength(0);
    });
  });

  it("keeps a saved draft open and retries a failed queued attachment upload", async () => {
    await signIn("admin");
    await getService().createCategory({
      name: "ลองอัปโหลด",
      description: "",
      sortOrder: 0,
    });
    const service = getService();
    const uploaded: KnowledgeAttachment[] = [];
    vi.spyOn(service, "listKnowledgeAttachments").mockImplementation(async (articleId) =>
      uploaded.filter((item) => item.articleId === articleId),
    );
    const addSpy = vi
      .spyOn(service, "addKnowledgeAttachment")
      .mockRejectedValueOnce(new Error("temporary storage failure"))
      .mockImplementation(async (articleId, file) => {
        const attachment = knowledgeAttachment(articleId, file, `retry-${file.name}`);
        uploaded.push(attachment);
        return attachment;
      });
    renderApp();

    fireEvent.click((await screen.findAllByRole("button", { name: /สร้างบทความ/ }))[0]!);
    let dialog = await screen.findByRole("dialog", { name: "สร้างบทความ" });
    fireEvent.change(within(dialog).getAllByRole("textbox")[0]!, {
      target: { value: "ร่างที่ต้องลองใหม่" },
    });
    const fileInput = dialog.querySelector<HTMLInputElement>('input[type="file"][multiple]');
    if (!fileInput) throw new Error("article attachment input missing");
    fireEvent.change(fileInput, {
      target: { files: [new File(["retry"], "retry.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกเป็นร่าง" }));

    dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    expect(await within(dialog).findByText("temporary storage failure")).toBeInTheDocument();
    expect(within(dialog).getByText("retry.pdf")).toBeInTheDocument();
    const draft = (await getService().listArticles()).find(
      (item) => item.title === "ร่างที่ต้องลองใหม่",
    );
    expect(draft?.status).toBe("draft");

    fireEvent.click(within(dialog).getByRole("button", { name: "ลองอัปโหลดไฟล์ที่ค้างอีกครั้ง" }));
    await waitFor(async () => {
      expect(await getService().listKnowledgeAttachments(draft!.id)).toEqual([
        expect.objectContaining({ fileName: "retry.pdf" }),
      ]);
    });
    expect(addSpy).toHaveBeenCalledTimes(2);
    expect((await getService().getArticleById(draft!.id)).status).toBe("draft");
    expect(within(dialog).queryByText("temporary storage failure")).not.toBeInTheDocument();
  });

  it("shows the shared menu and lets Admin create categories and rich-text draft articles", async () => {
    await signIn("admin");
    renderApp();

    expect(await screen.findAllByRole("link", { name: "ศูนย์คู่มือและประชาสัมพันธ์" })).toHaveLength(1);
    expect(await screen.findAllByRole("button", { name: /สร้างบทความ/ })).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: "จัดการหมวดหมู่" })[0]!);
    const categoryDialog = await screen.findByRole("dialog", { name: "จัดการหมวดหมู่" });
    const categoryFields = within(categoryDialog).getAllByRole("textbox");
    fireEvent.change(categoryFields[0]!, {
      target: { value: "แนวทางการทำงาน" },
    });
    fireEvent.change(categoryFields[1]!, {
      target: { value: "เอกสารประกอบการทำงาน" },
    });
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" }));
    await waitFor(async () => {
      expect((await getService().listCategories()).map((item) => item.name)).toContain(
        "แนวทางการทำงาน",
      );
    });
    await within(categoryDialog).findByText("แนวทางการทำงาน");
    fireEvent.click(
      within(categoryDialog).getByRole("button", { name: "แก้ไขหมวดหมู่ แนวทางการทำงาน" }),
    );
    fireEvent.change(within(categoryDialog).getAllByRole("textbox")[0]!, {
      target: { value: "คู่มือการทำงาน" },
    });
    fireEvent.click(within(categoryDialog).getByRole("button", { name: "บันทึกหมวดหมู่" }));
    await waitFor(async () => {
      expect((await getService().listCategories()).map((item) => item.name)).toContain(
        "คู่มือการทำงาน",
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "ปิด" }));

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /สร้างบทความ/ })[0]).toBeEnabled();
    });
    fireEvent.click(screen.getAllByRole("button", { name: /สร้างบทความ/ })[0]!);
    const articleDialog = await screen.findByRole("dialog", { name: "สร้างบทความ" });
    fireEvent.change(within(articleDialog).getAllByRole("textbox")[0]!, {
      target: { value: "วิธีใช้งานระบบ" },
    });
    const editor = within(articleDialog).getByRole("textbox", { name: "เนื้อหาบทความ" });
    editor.innerHTML =
      '<h2><strong>หัวข้อสำคัญ</strong></h2><p><em>ข้อความคู่มือ</em> <a href="javascript:alert(1)">ลิงก์ไม่ปลอดภัย</a></p>';
    fireEvent.input(editor);
    fireEvent.click(within(articleDialog).getByRole("button", { name: "บันทึกเป็นร่าง" }));

    await screen.findByRole("link", { name: "วิธีใช้งานระบบ" });
    const saved = (await getService().listArticles()).find(
      (article) => article.title === "วิธีใช้งานระบบ",
    );
    expect(saved).toMatchObject({
      status: "draft",
      richTextContent: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "หัวข้อสำคัญ", marks: [{ type: "bold" }] }],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "ข้อความคู่มือ", marks: [{ type: "italic" }] },
              { type: "text", text: " " },
              { type: "text", text: "ลิงก์ไม่ปลอดภัย" },
            ],
          },
        ],
      },
    });
    expect(await getService().listArticles()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "กำหนดข่าวเด่น" }));
    await waitFor(async () => {
      expect(
        (await getService().listArticles()).find((article) => article.id === saved?.id)?.isFeatured,
      ).toBe(true);
    });
    expect(await screen.findByText("ข่าวเด่น")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "ค้นหาชื่อบทความ" }), {
      target: { value: "ไม่มีผลลัพธ์" },
    });
    expect(await screen.findByText("ไม่พบบทความที่ตรงกับตัวกรอง")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "ค้นหาชื่อบทความ" }), {
      target: { value: "วิธีใช้งานระบบ" },
    });
    await screen.findByRole("link", { name: "วิธีใช้งานระบบ" });

    fireEvent.click(screen.getByRole("button", { name: "เผยแพร่" }));
    await waitFor(async () => {
      expect(
        (await getService().listArticles()).find((article) => article.id === saved?.id)?.status,
      ).toBe("published");
    });
    fireEvent.click(screen.getByRole("button", { name: "แก้ไข วิธีใช้งานระบบ" }));
    const editDialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    fireEvent.change(within(editDialog).getAllByRole("textbox")[0]!, {
      target: { value: "วิธีใช้งานระบบ (ปรับปรุง)" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: "บันทึกการแก้ไข" }));
    await screen.findByRole("link", { name: "วิธีใช้งานระบบ (ปรับปรุง)" });

    fireEvent.click(screen.getByRole("button", { name: "เก็บเข้าคลัง" }));
    const archiveDialog = await screen.findByRole("alertdialog", {
      name: "เก็บบทความเข้าคลัง?",
    });
    fireEvent.click(within(archiveDialog).getByRole("button", { name: "เก็บเข้าคลัง" }));
    await waitFor(async () => {
      expect(
        (await getService().listArticles()).find((article) => article.id === saved?.id)?.archivedAt,
      ).not.toBeNull();
    });
  });

  it("shows published articles only to Personnel and denies direct Draft access", async () => {
    await signIn("admin");
    const { article: published } = await seedCategoryAndArticle("published");
    const { article: draft } = await seedCategoryAndArticle("draft");
    const { article: archived } = await seedCategoryAndArticle("archived");
    await getAuthService().signOut();
    await signIn("personnel1");
    const { router } = renderApp();

    expect(await screen.findAllByRole("link", { name: "ศูนย์คู่มือและประชาสัมพันธ์" })).toHaveLength(1);
    expect(await screen.findByRole("link", { name: published.title })).toBeInTheDocument();
    expect(screen.queryByText(draft.title)).not.toBeInTheDocument();
    expect(screen.queryByText(archived.title)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /สร้างบทความ|จัดการหมวดหมู่|แก้ไข/ })).toBeNull();

    await router.navigate({
      to: "/knowledge/$articleId",
      params: { articleId: draft.id },
    });
    expect(await screen.findByText("ท่านเข้าถึงได้เฉพาะบทความที่เผยแพร่แล้ว")).toBeInTheDocument();
  });

  it("stages cover changes until save, updates cover queries, and renders covers on cards and details", async () => {
    await signIn("admin");
    const { article } = await seedCategoryAndArticle("draft");
    const service = getService();
    let coverImage: KnowledgeCoverImage | null = null;
    let coverBlob: Blob | null = null;
    vi.spyOn(service, "listArticles").mockImplementation(async () => [{ ...article, coverImage }]);
    vi.spyOn(service, "getArticleById").mockImplementation(async () => ({
      ...article,
      coverImage,
    }));
    vi.spyOn(service, "getArticleCover").mockImplementation(async () => coverBlob);
    vi.spyOn(service, "listKnowledgeAttachments").mockResolvedValue([]);
    const setCoverSpy = vi
      .spyOn(service, "setArticleCover")
      .mockImplementation(async (_articleId, file) => {
        coverImage = {
          blobKey: `knowledge:cover:${article.id}:${file.name}`,
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
          uploadedAt: new Date().toISOString(),
          uploadedBy: "u_admin",
        };
        coverBlob = file;
        return { ...article, coverImage };
      });
    vi.spyOn(service, "removeArticleCover").mockImplementation(async () => {
      coverImage = null;
      coverBlob = null;
      return { ...article, coverImage: null };
    });
    let urlSequence = 0;
    class TestURL extends URL {
      static override createObjectURL = vi.fn(() => `blob:knowledge-cover-${++urlSequence}`);
      static override revokeObjectURL = vi.fn();
    }
    vi.stubGlobal("URL", TestURL);
    renderApp();

    const openEditor = async () =>
      fireEvent.click(await screen.findByRole("button", { name: `แก้ไข ${article.title}` }));
    const chooseCover = (dialog: HTMLElement, file: File) => {
      const input = dialog.querySelector<HTMLInputElement>('input[type="file"]');
      if (!input) throw new Error("cover file input missing");
      fireEvent.change(input, { target: { files: [file] } });
    };

    await openEditor();
    let dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    chooseCover(dialog, new File(["cancelled"], "cancelled.png", { type: "image/png" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "ยกเลิก" }));
    await waitFor(async () => {
      expect((await service.getArticleById(article.id)).coverImage).toBeNull();
    });
    expect(setCoverSpy).not.toHaveBeenCalled();

    await openEditor();
    dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    chooseCover(dialog, new File(["first cover"], "first.png", { type: "image/png" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกการแก้ไข" }));
    await waitFor(async () => {
      expect((await service.getArticleById(article.id)).coverImage?.fileName).toBe("first.png");
    });
    const firstCardImage = await screen.findByRole("img", { name: "ภาพปกบทความ" });
    const firstSrc = firstCardImage.getAttribute("src");
    expect(firstSrc).toMatch(/^blob:knowledge-cover-/);

    fireEvent.click(screen.getByRole("link", { name: "เปิดรายละเอียด" }));
    expect(await screen.findByText("เนื้อหาบทความ")).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "ภาพปกบทความ" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "กลับศูนย์คู่มือฯ" }));
    await screen.findByRole("button", { name: `แก้ไข ${article.title}` });

    await openEditor();
    dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    chooseCover(dialog, new File(["second cover"], "second.webp", { type: "image/webp" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกการแก้ไข" }));
    await waitFor(async () => {
      expect((await service.getArticleById(article.id)).coverImage?.fileName).toBe("second.webp");
      expect(screen.getByRole("img", { name: "ภาพปกบทความ" }).getAttribute("src")).not.toBe(
        firstSrc,
      );
    });

    await openEditor();
    dialog = await screen.findByRole("dialog", { name: "แก้ไขบทความ" });
    fireEvent.click(within(dialog).getByRole("button", { name: "นำภาพออก" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกการแก้ไข" }));
    await waitFor(async () => {
      expect((await service.getArticleById(article.id)).coverImage).toBeNull();
      expect(screen.queryByRole("img", { name: "ภาพปกบทความ" })).not.toBeInTheDocument();
    });
    expect(setCoverSpy).toHaveBeenCalledTimes(2);
  });

  it("downloads attached files by calling the article-scoped K1 service", async () => {
    await signIn("admin");
    const { article } = await seedCategoryAndArticle("published");
    const attachment: KnowledgeAttachment = {
      id: "katt_test",
      articleId: article.id,
      fileName: "คู่มือ.pdf",
      mimeType: "application/pdf",
      size: 12,
      blobKey: "knowledge:katt_test",
      uploadedAt: "2026-12-22T00:00:00.000Z",
      uploadedBy: "u_admin",
    };
    const service = getService();
    const listSpy = vi.spyOn(service, "listKnowledgeAttachments").mockResolvedValue([attachment]);
    const blob = new Blob(["document"], { type: "application/pdf" });
    const downloadSpy = vi.spyOn(service, "getKnowledgeAttachment").mockResolvedValue(blob);
    class TestURL extends URL {
      static override createObjectURL = vi.fn(() => "blob:knowledge-test");
      static override revokeObjectURL = vi.fn();
    }
    vi.stubGlobal("URL", TestURL);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    await getAuthService().signOut();
    await signIn("personnel1");
    renderApp(`/knowledge/${article.id}`);

    fireEvent.click(await screen.findByRole("button", { name: "ดาวน์โหลด คู่มือ.pdf" }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith(article.id, attachment.id);
      expect(clickSpy).toHaveBeenCalled();
    });
    expect(listSpy).toHaveBeenCalledWith(article.id);
    expect(TestURL.createObjectURL).toHaveBeenCalledWith(blob);
  });
});
