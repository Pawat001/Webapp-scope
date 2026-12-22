import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { Bold, Italic, Link2, List, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isKnowledgeRichTextDocument } from "@/domain/knowledge";
import type { KnowledgeRichTextDocument, KnowledgeRichTextNode } from "@/domain/knowledge";
import { safeKnowledgeHref } from "./knowledge-helpers";

function renderInline(node: KnowledgeRichTextNode, key: string): ReactNode {
  if (node.type !== "text") return renderNodes(node.content ?? [], key);
  let content: React.ReactNode = node.text ?? "";
  for (const [index, mark] of (node.marks ?? []).entries()) {
    if (mark.type === "bold") content = <strong key={`${key}-b${index}`}>{content}</strong>;
    else if (mark.type === "italic") content = <em key={`${key}-i${index}`}>{content}</em>;
    else if (mark.type === "link") {
      const href =
        typeof mark.attrs?.["href"] === "string" ? safeKnowledgeHref(mark.attrs["href"]) : null;
      if (href) {
        content = (
          <a
            key={`${key}-a${index}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2"
          >
            {content}
          </a>
        );
      }
    }
  }
  return <Fragment key={key}>{content}</Fragment>;
}

function renderNodes(nodes: KnowledgeRichTextNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (node.type === "text" || node.type === "hardBreak") {
      return node.type === "hardBreak" ? <br key={key} /> : renderInline(node, key);
    }
    const children = renderNodes(node.content ?? [], key);
    if (node.type === "paragraph") return <p key={key}>{children}</p>;
    if (node.type === "heading") {
      const level = Number(node.attrs?.["level"]);
      if (level === 1) return <h2 key={key}>{children}</h2>;
      if (level === 3) return <h4 key={key}>{children}</h4>;
      return <h3 key={key}>{children}</h3>;
    }
    if (node.type === "bulletList") return <ul key={key}>{children}</ul>;
    if (node.type === "orderedList") return <ol key={key}>{children}</ol>;
    if (node.type === "listItem") return <li key={key}>{children}</li>;
    if (node.type === "blockquote") return <blockquote key={key}>{children}</blockquote>;
    if (node.type === "horizontalRule") return <hr key={key} />;
    return <div key={key}>{children}</div>;
  });
}

export function RichTextContent({ content }: { content: KnowledgeRichTextDocument }) {
  if (!isKnowledgeRichTextDocument(content)) {
    return <p role="alert">ไม่สามารถแสดงเนื้อหาบทความได้</p>;
  }
  return (
    <div
      className="knowledge-rich-text space-y-4 break-words leading-8 [&_h2]:mt-7 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-semibold [&_h4]:mt-5 [&_h4]:text-lg [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:italic"
      data-testid="knowledge-rich-text"
    >
      {renderNodes(content.content, "doc")}
    </div>
  );
}

function parseInline(element: Node): KnowledgeRichTextNode[] {
  if (element.nodeType === Node.TEXT_NODE) {
    const text = element.textContent ?? "";
    return text ? [{ type: "text", text }] : [];
  }
  if (!(element instanceof HTMLElement)) return [];
  const tag = element.tagName.toLowerCase();
  if (tag === "br") return [{ type: "hardBreak" }];

  const children = Array.from(element.childNodes).flatMap(parseInline);
  let mark: NonNullable<KnowledgeRichTextNode["marks"]>[number] | null = null;
  if (tag === "strong" || tag === "b") mark = { type: "bold" };
  else if (tag === "em" || tag === "i") mark = { type: "italic" };
  else if (tag === "a") {
    const href = safeKnowledgeHref(element.getAttribute("href") ?? "");
    if (href) mark = { type: "link", attrs: { href } };
  }
  if (!mark) return children;
  return children.map((node) =>
    node.type === "text" ? { ...node, marks: [...(node.marks ?? []), mark] } : node,
  );
}

function blockContent(element: HTMLElement): KnowledgeRichTextNode[] {
  const nodes = Array.from(element.childNodes).flatMap(parseInline);
  return nodes.length === 1 && nodes[0]?.type === "hardBreak" ? [] : nodes;
}

function parseBlock(element: HTMLElement): KnowledgeRichTextNode[] {
  const tag = element.tagName.toLowerCase();
  if (tag === "ul" || tag === "ol") {
    const items = Array.from(element.children)
      .filter((child) => child.tagName.toLowerCase() === "li")
      .map((item) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: blockContent(item as HTMLElement) }],
      }));
    return [{ type: tag === "ul" ? "bulletList" : "orderedList", content: items }];
  }
  if (tag === "h1" || tag === "h2" || tag === "h3") {
    return [
      {
        type: "heading",
        attrs: { level: Number(tag.slice(1)) },
        content: blockContent(element),
      },
    ];
  }
  if (tag === "blockquote") {
    return [{ type: "blockquote", content: blockContent(element) }];
  }
  return [{ type: "paragraph", content: blockContent(element) }];
}

function parseEditor(root: HTMLElement): KnowledgeRichTextDocument {
  const content = Array.from(root.children).flatMap((child) => parseBlock(child as HTMLElement));
  return { type: "doc", content };
}

function command(name: string, value?: string) {
  if (typeof document.execCommand === "function") document.execCommand(name, false, value);
}

export function RichTextEditor({
  initialValue,
  onChange,
  disabled = false,
}: {
  initialValue: KnowledgeRichTextDocument;
  onChange: (value: KnowledgeRichTextDocument) => void;
  disabled?: boolean;
}) {
  const [initialDocument] = useState(initialValue);
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const savedSelection = useRef<Range | null>(null);
  const rendered = useMemo(() => renderNodes(initialDocument.content, "editor"), [initialDocument]);
  const emitChange = () => {
    if (root.current) onChange(parseEditor(root.current));
  };
  const rememberSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && root.current?.contains(selection.anchorNode)) {
      savedSelection.current = selection.getRangeAt(0).cloneRange();
    }
  };
  const applyCommand = (name: string, value?: string) => {
    root.current?.focus();
    const selection = window.getSelection();
    if (selection && savedSelection.current) {
      selection.removeAllRanges();
      selection.addRange(savedSelection.current);
    }
    command(name, value);
    emitChange();
  };
  const addLink = () => {
    const href = safeKnowledgeHref(linkValue);
    if (!href) {
      setLinkError("กรุณาใช้ลิงก์ http, https หรือ mailto ที่ถูกต้อง");
      return;
    }
    setLinkError("");
    applyCommand("createLink", href);
    setLinkValue("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 p-1">
        <Select onValueChange={(tag) => applyCommand("formatBlock", tag)}>
          <SelectTrigger className="h-8 w-36" aria-label="รูปแบบข้อความ">
            <SelectValue placeholder="รูปแบบข้อความ" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="p">ย่อหน้า</SelectItem>
            <SelectItem value="h2">หัวข้อใหญ่</SelectItem>
            <SelectItem value="h3">หัวข้อย่อย</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="ตัวหนา"
          title="ตัวหนา"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyCommand("bold")}
        >
          <Bold />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="ตัวเอียง"
          title="ตัวเอียง"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyCommand("italic")}
        >
          <Italic />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="รายการหัวข้อย่อย"
          title="รายการหัวข้อย่อย"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyCommand("insertUnorderedList")}
        >
          <List />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="รายการลำดับเลข"
          title="รายการลำดับเลข"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyCommand("insertOrderedList")}
        >
          <ListOrdered />
        </Button>
        <div className="flex min-w-48 flex-1 items-center gap-1">
          <Input
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            placeholder="https://..."
            aria-label="ที่อยู่ลิงก์"
            className="h-8 min-w-0"
            disabled={disabled}
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="เพิ่มลิงก์ให้ข้อความที่เลือก"
            title="เพิ่มลิงก์ให้ข้อความที่เลือก"
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={addLink}
          >
            <Link2 />
          </Button>
        </div>
      </div>
      {linkError && (
        <p role="alert" className="text-xs text-destructive">
          {linkError}
        </p>
      )}
      <div
        ref={root}
        role="textbox"
        aria-label="เนื้อหาบทความ"
        aria-multiline="true"
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={() => {
          rememberSelection();
          emitChange();
        }}
        onMouseUp={rememberSelection}
        onKeyUp={rememberSelection}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData("text/plain");
          command("insertText", text);
          emitChange();
        }}
        className="min-h-64 rounded-md border bg-background px-4 py-3 text-sm leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_h2]:mt-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
      >
        {rendered.length ? (
          rendered
        ) : (
          <p>
            <br />
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        เลือกข้อความแล้วใช้แถบเครื่องมือจัดรูปแบบ · วางข้อความได้โดยไม่รับ HTML จากภายนอก
      </p>
    </div>
  );
}
