import { CornerDownLeft, Download, FileUp, Loader2, PenLine, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  loading: boolean;
  dragging: boolean;
  onPick: () => void;
}

export default function EmptyState({ loading, dragging, onPick }: EmptyStateProps) {
  return (
    <div className="proof-mat flex min-h-full items-center justify-center px-5 py-12">
      <div
        className={cn(
          'relative w-full max-w-[580px] rounded-[3px] border border-dashed bg-card/90 px-6 py-11 text-center transition-colors sm:px-10',
          dragging ? 'border-primary bg-primary/5' : 'border-border',
        )}
      >
        <span className="pointer-events-none absolute left-2.5 top-2.5 size-3 border-l border-t border-foreground/35" />
        <span className="pointer-events-none absolute right-2.5 top-2.5 size-3 border-r border-t border-foreground/35" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 size-3 border-b border-l border-foreground/35" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 size-3 border-b border-r border-foreground/35" />

        <div className="font-mono text-[10px] tracking-[0.3em] text-muted-foreground">
          PROOF SHEET · 校样
        </div>
        <h1 className="mt-4 font-serif text-[28px] font-bold leading-tight tracking-wide text-foreground sm:text-[32px]">
          把 PDF 放到校稿台上
        </h1>
        <p className="mx-auto mt-3 max-w-[400px] text-sm leading-relaxed text-muted-foreground">
          导入后像在 Word 里一样直接点进段落定位光标、拖选文字，改字、添字、加粗、改字号字色，其余版式原样保留。
        </p>

        <div className="mt-7">
          <Button size="lg" onClick={onPick} disabled={loading} className="h-11 px-6 text-[15px]">
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileUp className="size-4" />
            )}
            {loading ? '正在准备校样…' : '选择 PDF 文件'}
          </Button>
        </div>
        <div className="mt-3 text-xs text-muted-foreground">也可以把文件直接拖进这个页面</div>

        <div className="mx-auto mt-8 grid max-w-[430px] grid-cols-1 gap-2.5 border-t pt-5 text-left text-xs text-muted-foreground sm:grid-cols-2 sm:gap-x-5 sm:gap-y-3">
          <div className="flex items-start gap-1.5">
            <PenLine className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>点文字定位光标、拖选后改字删字，Enter 完成</span>
          </div>
          <div className="flex items-start gap-1.5">
            <CornerDownLeft className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>选中文字可加粗、斜体、下划线、改字号字色</span>
          </div>
          <div className="flex items-start gap-1.5">
            <Undo2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>Ctrl+Z 撤销、Ctrl+Y 重做，改错不慌</span>
          </div>
          <div className="flex items-start gap-1.5">
            <Download className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>导出 PDF 保留原版式</span>
          </div>
        </div>

        <div className="mt-6 font-mono text-[10px] tracking-wide text-muted-foreground/80">
          文件只在本机浏览器里处理，不会上传
        </div>
      </div>
    </div>
  );
}
