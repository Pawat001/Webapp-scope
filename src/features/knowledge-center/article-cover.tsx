import { useQuery } from "@tanstack/react-query";
import { Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { getService } from "@/services";
import { knowledgeKeys } from "./knowledge-helpers";

/**
 * Renders an article cover image from the file store.
 * Card variant shows a placeholder when absent; detail variant renders nothing.
 */
export function KnowledgeArticleCover({
  articleId,
  hasCover,
  variant = "card",
}: {
  articleId: string;
  hasCover: boolean;
  variant?: "card" | "detail";
}) {
  const query = useQuery({
    queryKey: knowledgeKeys.cover(articleId),
    queryFn: () => getService().getArticleCover(articleId),
    enabled: hasCover,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const blob = query.data;
    if (!blob) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [query.data]);

  const placeholder =
    variant === "card" ? (
      <div className="flex aspect-video w-full items-center justify-center bg-muted text-muted-foreground">
        <ImageIcon className="size-6" aria-hidden />
      </div>
    ) : null;

  if (!hasCover) return placeholder;
  if (query.isLoading) {
    return variant === "card" ? (
      <div className="aspect-video w-full animate-pulse bg-muted" aria-hidden />
    ) : null;
  }
  if (!url) return placeholder;

  return (
    <img
      src={url}
      alt="ภาพปกบทความ"
      loading="lazy"
      className={
        variant === "card"
          ? "aspect-video w-full object-cover"
          : "aspect-video w-full rounded-lg border object-cover"
      }
    />
  );
}
