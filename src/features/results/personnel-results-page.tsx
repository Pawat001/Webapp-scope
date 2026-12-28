import { useState } from "react";
import { CalendarOff, ClipboardCheck } from "lucide-react";
import { errorMessage, usePersonnelPublishedResult, usePeriods } from "@/app/queries";
import {
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  StatCard,
} from "@/components/common/page";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/domain/format";
import { formatScore } from "@/domain/scoring";
import { ServiceError } from "@/services";

export function PersonnelResultsPage() {
  const periods = usePeriods();
  const [periodId, setPeriodId] = useState<string>();
  const selectedId =
    periods.data?.find((period) => period.id === periodId)?.id ??
    periods.data?.find((period) => period.publishedAt !== null)?.id ??
    periods.data?.[0]?.id;
  const result = usePersonnelPublishedResult(selectedId);
  if (periods.isLoading) return <LoadingBlock rows={5} />;
  if (periods.error)
    return (
      <ErrorState message={errorMessage(periods.error)} onRetry={() => void periods.refetch()} />
    );
  const selected = periods.data?.find((period) => period.id === selectedId);
  return (
    <>
      <PageHeader
        title="ผลการประเมินของฉัน"
        description="คะแนนจะแสดงเมื่อผู้ดูแลระบบเผยแพร่ผลการประเมินแล้ว."
        actions={
          periods.data?.length ? (
            <Select value={selectedId} onValueChange={setPeriodId}>
              <SelectTrigger className="w-64" aria-label="รอบการประเมิน">
                <SelectValue placeholder="เลือกรอบการประเมิน" />
              </SelectTrigger>
              <SelectContent>
                {periods.data.map((period) => (
                  <SelectItem key={period.id} value={period.id}>
                    {period.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : undefined
        }
      />
      {!selected ? (
        <div className="surface">
          <EmptyState
            icon={CalendarOff}
            title="ยังไม่มีรอบการประเมิน"
            description="เมื่อมีรอบการประเมิน ผลจะแสดงที่หน้านี้หลังเผยแพร่"
          />
        </div>
      ) : result.isLoading || result.isFetching ? (
        <LoadingBlock rows={5} />
      ) : result.error ? (
        result.error instanceof ServiceError && result.error.code === "CONFLICT" ? (
          <div className="surface">
            <EmptyState
              icon={ClipboardCheck}
              title="ยังไม่เผยแพร่ผลการประเมิน"
              description="ผู้ดูแลระบบยังไม่ได้เผยแพร่ผลของรอบนี้ จึงยังไม่แสดงคะแนน"
            />
          </div>
        ) : (
          <ErrorState message={errorMessage(result.error)} onRetry={() => void result.refetch()} />
        )
      ) : !result.data ? (
        <div className="surface">
          <EmptyState
            icon={ClipboardCheck}
            title="ไม่มีผลการประเมินในรอบนี้"
            description="ไม่พบแบบประเมินที่ได้รับอนุมัติสำหรับบัญชีของท่าน"
          />
        </div>
      ) : (
        <section aria-label="ผลการประเมินที่เผยแพร่" className="space-y-4">
          <div className="surface p-4">
            <p className="font-medium">{result.data.period.name}</p>
            <p className="text-sm text-muted-foreground">
              เผยแพร่เมื่อ {formatDate(result.data.period.publishedAt)}
            </p>
          </div>
          <StatCard
            label="คะแนนรวมที่อนุมัติ"
            value={`${formatScore(result.data.totalScore)} / ${result.data.totalMaxScore === null ? "—" : formatScore(result.data.totalMaxScore)}`}
            hint={
              result.data.totalMaxScore === null
                ? "ไม่สามารถระบุคะแนนเต็มได้ เนื่องจากบางเกณฑ์ไม่มีเพดานคะแนนรวมที่กำหนดไว้"
                : undefined
            }
          />
          <section className="surface overflow-hidden" aria-label="คะแนนรายรายการ">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>เกณฑ์ / รายการ</TableHead>
                  <TableHead className="text-right">คะแนนที่อนุมัติ / คะแนนสูงสุด</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.items.map((item) => (
                  <TableRow key={item.entryId}>
                    <TableCell>{item.criterionTitle}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatScore(item.score)} /{" "}
                      {item.maxScore === null ? "—" : formatScore(item.maxScore)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </section>
      )}
    </>
  );
}
