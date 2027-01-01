import { CornerDownLeft, Download, FileUp, Loader2, LockKeyhole, MonitorDown, PenLine, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DESKTOP_DOWNLOAD_FILE, DESKTOP_DOWNLOAD_URL } from '@/lib/download';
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
          'glass-panel relative w-full max-w-[620px] rounded-[24px] px-6 py-10 text-center transition-all duration-200 sm:px-10 sm:py-12',
          dragging && 'border-primary/45 bg-white/90 ring-2 ring-primary/25',
        )}
      >
        <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/80 bg-white/80 text-primary shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-12px_rgba(15,23,42,0.22)]">
          <FileUp className="size-5" />
        </div>

        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-slate-200/75 bg-white/60 px-2.5 py-1 font-mono text-[10px] font-medium tracking-[0.18em] text-muted-foreground">
          PDF 文字校改
        </div>

        <h1 className="mt-3.5 text-[26px] font-semibold leading-tight tracking-tight text-slate-900 sm:text-[30px]">
          把 PDF 放到校稿台上
        </h1>
        <p className="mx-auto mt-3 max-w-[430px] text-[13.5px] leading-6 text-muted-foreground">
          导入后像在 Word 里一样直接点进段落定位光标、拖选文字，改字、添字、加粗、改字号字色，其余版式原样保留。
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            size="lg"
            onClick={onPick}
            disabled={loading}
            className="h-11 rounded-xl px-6 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.12),0_10px_22px_-10px_hsl(6_68%_48%_/_0.65)]"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileUp className="size-4" />
            )}
            {loading ? '正在准备校样…' : '选择 PDF 文件'}
          </Button>
          {DESKTOP_DOWNLOAD_URL && (
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-11 rounded-xl border-slate-200/85 bg-white/70 px-5 text-[13px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-white hover:shadow-sm"
            >
              <a
                href={DESKTOP_DOWNLOAD_URL}
                download={DESKTOP_DOWNLOAD_FILE}
                title={`下载 Windows 桌面版（${DESKTOP_DOWNLOAD_FILE}）`}
              >
                <MonitorDown className="size-4 text-primary" />
                <span className="inline-flex items-center gap-1.5">
                  下载 Windows 桌面版
                  <span className="rounded-md bg-slate-900/[0.055] px-1.5 py-0.5 text-[10px] font-medium leading-none tracking-wide text-muted-foreground">
                    .exe
                  </span>
                </span>
              </a>
            </Button>
          )}
        </div>
        <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground/85">
          <span className="size-1 rounded-full bg-slate-300" />
          也可以把文件直接拖进这个页面
          <span className="size-1 rounded-full bg-slate-300" />
        </div>

        <div className="mx-auto mt-8 grid max-w-[480px] grid-cols-1 gap-2 border-t border-slate-200/70 pt-6 text-left text-xs text-muted-foreground sm:grid-cols-2">
          {[
            { icon: PenLine, text: '点文字定位光标、拖选后改字删字，Enter 完成' },
            { icon: CornerDownLeft, text: '选中文字可加粗、斜体、下划线、改字号字色' },
            { icon: Undo2, text: 'Ctrl+Z 撤销、Ctrl+Y 重做，改错不慌' },
            { icon: Download, text: '导出 PDF 保留原版式' },
          ].map((item) => (
            <div
              key={item.text}
              className="flex items-start gap-2.5 rounded-xl border border-slate-200/65 bg-white/45 px-3 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
            >
              <span className="mt-px grid size-6 shrink-0 place-items-center rounded-lg bg-primary/[0.075] text-primary">
                <item.icon className="size-3.5" />
              </span>
              <span className="text-[12px] leading-5 text-slate-600">{item.text}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground/80">
          <LockKeyhole className="size-3" />
          文件只在本机浏览器里处理，不会上传
        </div>
      </div>
    </div>
  );
}
