import { Download, FileText, Loader2, Plus, Redo2, RefreshCw, RotateCcw, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
    <header className="relative z-40 flex h-14 shrink-0 items-center gap-3 border-b bg-card px-3 sm:px-4">
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[3px] bg-primary font-serif text-base font-bold text-primary-foreground shadow-sm">
          校
        </span>
        <div className="leading-none">
          <div className="font-serif text-[17px] font-bold tracking-wide text-foreground">
            校稿台
          </div>
          <div className="mt-1 hidden text-[10px] tracking-[0.2em] text-muted-foreground sm:block">
            PDF 文字校改
          </div>
        </div>
      </div>

      {hasFile && (
        <div className="ml-1 hidden min-w-0 items-center gap-2 border-l pl-3 md:flex">
          <FileText className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="max-w-[220px] truncate text-sm text-foreground" title={fileName ?? ''}>
            {fileName}
          </span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{pageCount} 页</span>
          <span className="shrink-0 text-muted-foreground/50">·</span>
          <span className="shrink-0 font-mono text-xs text-primary">已改 {editCount} 处</span>
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
        {hasFile && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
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
              className="size-8 shrink-0"
              onClick={onRedo}
              disabled={!canRedo}
              title="重做 (Ctrl+Y)"
              aria-label="重做"
            >
              <Redo2 className="size-4" />
            </Button>
            <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />

            <Button
              variant={insertMode ? 'default' : 'ghost'}
              size="sm"
              onClick={onToggleInsert}
              title={insertMode ? '取消添加（Esc）' : '在页面上点一下要加字的位置，新增一段文字'}
              aria-pressed={insertMode}
              className="shrink-0"
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">{insertMode ? '点页面落笔…' : '加文字'}</span>
            </Button>

            <Button variant="ghost" size="sm" onClick={onPickFile}>
              <RefreshCw className="size-3.5" />
              <span className="hidden sm:inline">换文件</span>
            </Button>

            {editCount > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="sm">
                    <RotateCcw className="size-3.5" />
                    <span className="hidden sm:inline">还原全部</span>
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
              className="px-3"
            >
              {exporting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              导出 PDF
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
