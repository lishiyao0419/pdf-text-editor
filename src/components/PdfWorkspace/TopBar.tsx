import { Download, FileText, Loader2, MonitorDown, Plus, Redo2, RefreshCw, RotateCcw, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DESKTOP_DOWNLOAD_FILE, DESKTOP_DOWNLOAD_URL } from '@/lib/download';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface TopBarProps {
  fileName: string | null;
  pageCount: number;
  editCount: number;
  exporting: boolean;
  canUndo: boolean;
  canRedo: boolean;
  insertMode: boolean;
  onToggleInsert: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPickFile: () => void;
  onRevertAll: () => void;
  onExport: () => void;
}

export default function TopBar({
  fileName,
  pageCount,
  editCount,
  exporting,
  canUndo,
  canRedo,
  insertMode,
  onToggleInsert,
  onUndo,
  onRedo,
  onPickFile,
  onRevertAll,
  onExport,
}: TopBarProps) {
  const hasFile = fileName !== null;

  return (
    <header className="relative z-40 flex h-14 shrink-0 items-center gap-2 border-b border-slate-200/75 bg-white/72 px-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.035)] backdrop-blur-xl supports-[backdrop-filter]:bg-white/65 sm:gap-3 sm:px-4">
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[10px] bg-primary text-[15px] font-semibold text-primary-foreground shadow-[0_1px_2px_rgba(15,23,42,0.14),0_6px_14px_-6px_hsl(6_68%_48%_/_0.55)] ring-1 ring-inset ring-white/20">
          校
        </span>
        <div className="hidden leading-none sm:block">
          <div className="text-[15px] font-semibold tracking-tight text-foreground">校稿台</div>
          <div className="mt-1 hidden text-[9.5px] font-medium tracking-[0.16em] text-muted-foreground/80 sm:block">
            PDF 文字校改
          </div>
        </div>
      </div>

      {hasFile && (
        <div className="ml-1.5 hidden min-w-0 items-center gap-2 rounded-xl border border-slate-200/70 bg-white/55 py-1 pl-1.5 pr-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] md:flex">
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-slate-900/[0.045] text-slate-500">
            <FileText className="size-3.5" />
          </span>
          <span
            className="max-w-[200px] truncate text-[12.5px] font-medium text-foreground"
            title={fileName ?? ''}
          >
            {fileName}
          </span>
          <span className="h-3.5 w-px bg-slate-200" aria-hidden />
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{pageCount} 页</span>
          <span className="shrink-0 rounded-full bg-primary/[0.08] px-2 py-0.5 text-[11px] font-medium text-primary">
            已改 {editCount} 处
          </span>
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        {hasFile && DESKTOP_DOWNLOAD_URL && (
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 rounded-[10px] px-2 text-[12.5px] text-slate-600 hover:bg-white/80 hover:text-foreground hover:shadow-xs sm:px-2.5"
            title={`下载 Windows 桌面版（${DESKTOP_DOWNLOAD_FILE}）`}
          >
            <a
              href={DESKTOP_DOWNLOAD_URL}
              download={DESKTOP_DOWNLOAD_FILE}
              aria-label={`下载 Windows 桌面版（${DESKTOP_DOWNLOAD_FILE}）`}
            >
              <MonitorDown className="size-3.5 text-primary" />
              <span className="hidden lg:inline">下载桌面版</span>
            </a>
          </Button>
        )}
        {hasFile && (
          <>
            <div className="flex items-center gap-0.5 rounded-xl border border-slate-200/75 bg-white/55 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-[9px] text-slate-500 hover:bg-white hover:text-foreground hover:shadow-xs"
                onClick={onUndo}
                disabled={!canUndo}
                title="撤销 (Ctrl+Z)"
                aria-label="撤销"
              >
                <Undo2 className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-[9px] text-slate-500 hover:bg-white hover:text-foreground hover:shadow-xs"
                onClick={onRedo}
                disabled={!canRedo}
                title="重做 (Ctrl+Y)"
                aria-label="重做"
              >
                <Redo2 className="size-4" />
              </Button>
            </div>

            <span className="mx-0.5 hidden h-5 w-px bg-slate-200/90 sm:block" aria-hidden />

            <div className="flex items-center gap-1.5">
              <Button
                variant={insertMode ? 'default' : 'ghost'}
                size="sm"
                onClick={onToggleInsert}
                title={insertMode ? '取消添加（Esc）' : '在页面上点一下要加字的位置，新增一段文字'}
                aria-pressed={insertMode}
                className={
                  insertMode
                    ? 'h-8 shrink-0 gap-1.5 rounded-[10px] px-2 text-[12.5px] shadow-sm sm:px-2.5'
                    : 'h-8 shrink-0 gap-1.5 rounded-[10px] border-slate-200/75 bg-white/55 px-2 text-[12.5px] text-slate-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] hover:border-slate-300/80 hover:bg-white hover:text-foreground hover:shadow-xs sm:px-2.5'
                }
              >
                <Plus className="size-3.5" />
                <span className="hidden sm:inline">加文字</span>
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={onPickFile}
                title="换一份 PDF"
                className="h-8 shrink-0 gap-1.5 rounded-[10px] px-2 text-[12.5px] text-slate-600 hover:bg-white/80 hover:text-foreground hover:shadow-xs sm:px-2.5"
              >
                <RefreshCw className="size-3.5" />
                <span className="hidden sm:inline">换文件</span>
              </Button>

              {editCount > 0 && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 shrink-0 gap-1.5 rounded-[10px] px-2 text-[12.5px] text-slate-500 hover:bg-white/80 hover:text-foreground hover:shadow-xs sm:px-2.5"
                    >
                      <RotateCcw className="size-3.5" />
                      <span className="hidden lg:inline">还原全部</span>
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>还原全部 {editCount} 处改动？</AlertDialogTitle>
                      <AlertDialogDescription>
                        页面会回到导入时的原始文字；如果点错了，还可以按 Ctrl+Z 撤销这一步。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>取消</AlertDialogCancel>
                      <AlertDialogAction onClick={onRevertAll}>还原</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}

              <Button
                size="sm"
                onClick={onExport}
                disabled={exporting || editCount === 0}
                className="h-8 shrink-0 gap-1.5 rounded-[10px] px-3 text-[12.5px] shadow-[0_1px_2px_rgba(15,23,42,0.12),0_6px_16px_-8px_hsl(6_68%_48%_/_0.7)] sm:px-3.5"
              >
                {exporting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                导出 PDF
              </Button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
