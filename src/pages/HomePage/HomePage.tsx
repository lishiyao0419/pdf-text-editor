import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, ListChecks, Loader2, MousePointerClick, Plus } from 'lucide-react';
import { toast } from '@/lib/toast';
import EmptyState from '@/components/PdfWorkspace/EmptyState';
import EditList from '@/components/PdfWorkspace/EditList';
import FormatBar from '@/components/PdfWorkspace/FormatBar';
import PdfPageView from '@/components/PdfWorkspace/PdfPageView';
import TopBar from '@/components/PdfWorkspace/TopBar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { openPdfTask } from '@/lib/pdf-document';
import { buildEditedPdf } from '@/lib/pdf-export';
import { normalizeParagraphText } from '@/lib/paragraph-layout';
import {
  activeEditor,
  applyFontSize,
  applyForeColor,
  FONT_SIZE_STEPS,
  queryActiveFormat,
  toggleInline,
  type IActiveFormat,
} from '@/lib/rich-edit';
import { layoutRichRuns, normalizeRuns, runsEqual, runsToPlain } from '@/lib/rich-layout';
import {
  buildEditMeta,
  buildSourceRuns,
  pickInsertStyle,
} from '@/lib/source-style';
import type {
  IBlockEdit,
  ILineInk,
  IPageSize,
  IPdfSource,
  IPendingInsert,
  IRun,
  ISourceFont,
  ITextBlock,
} from '@/lib/pdf-types';

interface IEditState {
  current: Record<string, IBlockEdit>;
  past: Record<string, IBlockEdit>[];
  future: Record<string, IBlockEdit>[];
}

interface IEditingTarget {
  blockId: string;
  point: { x: number; y: number } | null;
  clickCount: number;
}

const EMPTY_EDITS: IEditState = { current: {}, past: [], future: [] };
const HISTORY_LIMIT = 100;
const FALLBACK_INK: ILineInk = { bg: [255, 255, 255], fg: [24, 24, 28] };

/** 新增文字的常用字号（pt） */
const INSERT_SIZES: { label: string; pt: number }[] = [
  { label: '五号', pt: 10.5 },
  { label: '小四', pt: 12 },
  { label: '四号', pt: 14 },
  { label: '小三', pt: 15 },
  { label: '三号', pt: 16 },
  { label: '小二', pt: 18 },
  { label: '二号', pt: 22 },
];
/** 新增文字的行距倍数 */
const INSERT_LEADING = 1.55;

/** 记一步历史：新快照压栈，重做栈清空 */
function pushEdits(state: IEditState, next: Record<string, IBlockEdit>): IEditState {
  if (next === state.current) return state;
  const past = [...state.past, state.current].slice(-HISTORY_LIMIT);
  return { current: next, past, future: [] };
}

function dropEdit(map: Record<string, IBlockEdit>, key: string): Record<string, IBlockEdit> {
  if (!map[key]) return map;
  const next = { ...map };
  delete next[key];
  return next;
}

export default function HomePage() {
  const [source, setSource] = useState<IPdfSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [blocksByPage, setBlocksByPage] = useState<Record<number, ITextBlock[]>>({});
  const [fonts, setFonts] = useState<Record<string, ISourceFont>>({});
  const [inkByLine, setInkByLine] = useState<Record<string, ILineInk>>({});
  const [editState, setEditState] = useState<IEditState>(EMPTY_EDITS);
  const [editing, setEditing] = useState<IEditingTarget | null>(null);
  const [insertMode, setInsertMode] = useState(false);
  const [insertSize, setInsertSize] = useState(12);
  const [pendingInsert, setPendingInsert] = useState<IPendingInsert | null>(null);
  const [formatState, setFormatState] = useState<IActiveFormat>({
    bold: false,
    italic: false,
    underline: false,
    sizePt: 12,
    color: null,
  });
  const [exporting, setExporting] = useState(false);
  const [editsOpen, setEditsOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [stageWidth, setStageWidth] = useState(() => Math.max(window.innerWidth - 360, 320));
  const [dpr] = useState(() => Math.min(window.devicePixelRatio || 1, 2));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taskRef = useRef<ReturnType<typeof openPdfTask> | null>(null);
  const docTokenRef = useRef(0);
  const dragDepth = useRef(0);
  const insertSeq = useRef(0);

  const edits = editState.current;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setStageWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const openFile = useCallback(async (file: File) => {    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      toast.error('请选择 PDF 文件');
      return;
    }
    setLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // pdf.js 会把传进去的 buffer 转移给 worker，这里给它一份副本，原件留着导出用
      const task = openPdfTask(bytes.slice());
      const doc = await task.promise;
      const pageSizes: IPageSize[] = [];
      for (let i = 1; i <= doc.numPages; i += 1) {
        const page = await doc.getPage(i);
        const viewport = page.getViewport({ scale: 1 });
        pageSizes.push({ width: viewport.width, height: viewport.height });
        page.cleanup();
      }
      const prevTask = taskRef.current;
      taskRef.current = task;
      if (prevTask && prevTask !== task) void prevTask.destroy().catch(() => undefined);

      docTokenRef.current += 1;
      setSource({ name: file.name, bytes, doc, pageSizes });
      setBlocksByPage({});
      setFonts({});
      setInkByLine({});
      setEditState(EMPTY_EDITS);
      setEditing(null);
      setInsertMode(false);
      setPendingInsert(null);
      setEditsOpen(false);
      toast.success(`已打开 ${file.name}，共 ${doc.numPages} 页`);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      toast.error(
        /password/i.test(message)
          ? '这份 PDF 设置了打开密码，暂时改不了'
          : '这份文件打不开，可能已损坏或不是有效的 PDF',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const requestOpen = useCallback(
    (file: File) => {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!isPdf) {
        toast.error('请选择 PDF 文件');
        return;
      }
      if (Object.keys(edits).length > 0) {
        setPendingFile(file);
        return;
      }
      void openFile(file);
    },
    [edits, openFile],
  );

  const pickFile = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) requestOpen(file);
  };

  const handleBlocks = useCallback((pageIndex: number, blocks: ITextBlock[]) => {
    setBlocksByPage((prev) => ({ ...prev, [pageIndex]: blocks }));
  }, []);

  const handleFonts = useCallback((samples: Record<string, ISourceFont>) => {
    setFonts((prev) => {
      let changed = false;
      for (const [key, value] of Object.entries(samples)) {
        if (!prev[key] || prev[key].css !== value.css || prev[key].name !== value.name) {
          changed = true;
          break;
        }
      }
      return changed ? { ...prev, ...samples } : prev;
    });
  }, []);

  const handleInk = useCallback((pageIndex: number, samples: Record<string, ILineInk>) => {
    void pageIndex;
    setInkByLine((prev) => ({ ...prev, ...samples }));
  }, []);

  const handleSelectBlock = useCallback(
    (blockId: string, point: { x: number; y: number }, clickCount: number) => {
      setPendingInsert(null);
      setEditing({ blockId, point, clickCount });
    },
    [],
  );

  const handleCancelEdit = useCallback(() => {
    setEditing(null);
  }, []);

  const handleApplyEdit = useCallback(
    async (block: ITextBlock, rawRuns: IRun[][], rawText: string) => {
      void rawText;
      const token = docTokenRef.current;
      const normalized = normalizeRuns(rawRuns, block.size);
      const text = runsToPlain(normalized);
      const original = normalizeParagraphText(block.text);
      const sourceRuns = buildSourceRuns(block, fonts, inkByLine);
      const meta = buildEditMeta(block, inkByLine);
      setEditing(null);

      // 文字和格式都和源文件完全一致：不算改动
      if (text === original && runsEqual(normalized, sourceRuns, block.size)) {
        setEditState((prev) => pushEdits(prev, dropEdit(prev.current, block.id)));
        return;
      }

      const boxWidth = Math.max(block.x2 - block.x, block.size);
      const base = {
        blockId: block.id,
        pageIndex: block.pageIndex,
        text,
        original: block.text,
        x: block.x,
        x2: block.x2,
        baseline: block.baseline,
        size: block.size,
        lineCount: block.lineCount,
        leading: block.leading,
        bg: meta.bg,
        fg: meta.fg,
        covers: meta.covers,
      };

      if (!text) {
        const cleared: IBlockEdit = {
          ...base,
          fontSize: block.size,
          runs: [],
          lines: [],
        };
        setEditState((prev) => pushEdits(prev, { ...prev.current, [block.id]: cleared }));
        return;
      }

      let layout: Awaited<ReturnType<typeof layoutRichRuns>>;
      try {
        layout = await layoutRichRuns(normalized, block.baseKind, block.size, boxWidth, {
          leadingRatio: block.leading / Math.max(block.size, 1),
          allowedLines: block.lineCount,
        });
      } catch {
        toast.error('这段文字排版失败了，请再试一次');
        return;
      }
      if (token !== docTokenRef.current) return;

      if (block.align === 'center') {
        for (const line of layout.lines) {
          const offset = Math.max((boxWidth - line.width) / 2, 0);
          if (offset > 0) {
            line.pieces.forEach((piece) => {
              piece.x += offset;
            });
          }
        }
      }

      const edit: IBlockEdit = {
        ...base,
        fontSize: layout.fontSize,
        runs: normalized,
        lines: layout.lines,
      };
      setEditState((prev) => pushEdits(prev, { ...prev.current, [block.id]: edit }));
    },
    [inkByLine, fonts],
  );

  const handleToggleInsert = useCallback(() => {
    setEditing(null);
    setInsertMode((prev) => !prev);
  }, []);

  const handleInsertPoint = useCallback(
    (pageIndex: number, x: number, baseline: number, width: number) => {
      setEditing(null);
      setInsertMode(false);
      const style = pickInsertStyle(blocksByPage, pageIndex, x, baseline, fonts, inkByLine);
      setPendingInsert({
        pageIndex,
        x,
        baseline,
        size: insertSize,
        width,
        fontFamily: style.fontFamily,
        color: style.color,
        bg: style.bg,
      });
    },
    [insertSize, blocksByPage, fonts, inkByLine],
  );

  const handleSelectInsert = useCallback(
    (blockId: string, point: { x: number; y: number }, clickCount: number) => {
      const edit = edits[blockId];
      if (!edit) return;
      setEditing(null);
      setInsertMode(false);
      setPendingInsert({
        pageIndex: edit.pageIndex,
        x: edit.x,
        baseline: edit.baseline,
        size: edit.size,
        width: edit.x2 - edit.x,
        blockId: edit.blockId,
        initialText: edit.text,
        initialRuns: edit.runs,
        point,
        clickCount,
        fontFamily: edit.runs[0]?.[0]?.fontFamily ?? null,
        color: edit.fg,
        bg: edit.bg,
      });
    },
    [edits],
  );

  const handleCancelInsert = useCallback(() => {
    setPendingInsert(null);
  }, []);

  const handleCommitInsert = useCallback(
    async (rawRuns: IRun[][], rawText: string) => {
      void rawText;
      const pending = pendingInsert;
      if (!pending) return;
      const token = docTokenRef.current;
      const normalized = normalizeRuns(rawRuns, pending.size);
      const text = runsToPlain(normalized);
      setPendingInsert(null);

      if (!text) {
        // 没写字：已有的新增段落视为清空，新落笔的直接作废
        if (pending.blockId) {
          const removeId = pending.blockId;
          setEditState((prev) => pushEdits(prev, dropEdit(prev.current, removeId)));
        }
        return;
      }

      let layout: Awaited<ReturnType<typeof layoutRichRuns>>;
      try {
        layout = await layoutRichRuns(normalized, 'sans', pending.size, pending.width, {
          leadingRatio: INSERT_LEADING,
        });
      } catch {
        toast.error('这段文字排版失败了，请再试一次');
        return;
      }
      if (token !== docTokenRef.current) return;

      const blockId = pending.blockId ?? `ins-${Date.now().toString(36)}-${(insertSeq.current += 1)}`;
      const edit: IBlockEdit = {
        kind: 'insert',
        blockId,
        pageIndex: pending.pageIndex,
        text,
        original: '',
        x: pending.x,
        x2: pending.x + pending.width,
        baseline: pending.baseline,
        size: pending.size,
        lineCount: layout.lines.length,
        leading: pending.size * INSERT_LEADING,
        fontSize: pending.size,
        runs: normalized,
        lines: layout.lines,
        bg: pending.bg ?? FALLBACK_INK.bg,
        fg: pending.color ?? FALLBACK_INK.fg,
      };
      setEditState((prev) => pushEdits(prev, { ...prev.current, [blockId]: edit }));
    },
    [pendingInsert],
  );

  // 进入 / 退出编辑态时，同步格式工具条的当前状态（粗体、斜体、下划线、字号、字色）
  const editorActive = editing !== null || pendingInsert !== null;

  const refreshFormat = useCallback(() => {
    const ae = activeEditor();
    if (!ae) return;
    const scale = Number(ae.dataset.editorScale || 1);
    const fallback = Number(ae.dataset.editorDefaultSize || 12);
    const f = queryActiveFormat(scale, fallback);
    if (f) setFormatState(f);
  }, []);

  useEffect(() => {
    if (!editorActive) return;
    const onChange = () => refreshFormat();
    document.addEventListener('selectionchange', onChange);
    document.addEventListener('input', onChange, true);
    document.addEventListener('keyup', onChange, true);
    document.addEventListener('mouseup', onChange, true);
    // 编辑器在本次渲染里刚挂载，等下一帧再读一次当前格式
    const raf = window.requestAnimationFrame(() => refreshFormat());
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('selectionchange', onChange);
      document.removeEventListener('input', onChange, true);
      document.removeEventListener('keyup', onChange, true);
      document.removeEventListener('mouseup', onChange, true);
    };
  }, [editorActive, refreshFormat]);

  const handleToggleFormat = useCallback(
    (cmd: 'bold' | 'italic' | 'underline') => {
      toggleInline(cmd);
      refreshFormat();
    },
    [refreshFormat],
  );

  const handleFormatColor = useCallback(
    (hex: string) => {
      applyForeColor(hex);
      refreshFormat();
    },
    [refreshFormat],
  );

  const handleStepSize = useCallback(
    (dir: 1 | -1) => {
      const ae = activeEditor();
      if (!ae) return;
      const scale = Number(ae.dataset.editorScale || 1);
      const fallback = Number(ae.dataset.editorDefaultSize || 12);
      const cur = queryActiveFormat(scale, fallback)?.sizePt ?? fallback;
      const next =
        dir > 0
          ? (FONT_SIZE_STEPS.find((s) => s > cur + 0.2) ?? FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1])
          : ([...FONT_SIZE_STEPS].reverse().find((s) => s < cur - 0.2) ?? FONT_SIZE_STEPS[0]);
      if (Math.abs(next - cur) < 0.05) return;
      applyFontSize(next, scale);
      refreshFormat();
    },
    [refreshFormat],
  );

  // 添加文字模式下按 Esc 退出落笔状态
  useEffect(() => {
    if (!insertMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInsertMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [insertMode]);

  const handleRevert = useCallback((blockId: string) => {
    setEditsOpen(false);
    setEditing(null);
    setPendingInsert(null);
    setEditState((prev) => pushEdits(prev, dropEdit(prev.current, blockId)));
  }, []);

  const handleRevertAll = useCallback(() => {
    setEditing(null);
    setPendingInsert(null);
    setInsertMode(false);
    setEditState((prev) => (Object.keys(prev.current).length === 0 ? prev : pushEdits(prev, {})));
    toast.info('已还原全部改动，可用 Ctrl+Z 撤销');
  }, []);

  const handleUndo = useCallback(() => {
    setEditing(null);
    setPendingInsert(null);
    setEditState((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        current: previous,
        past: prev.past.slice(0, -1),
        future: [prev.current, ...prev.future].slice(0, HISTORY_LIMIT),
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setEditing(null);
    setPendingInsert(null);
    setEditState((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        current: next,
        past: [...prev.past, prev.current].slice(-HISTORY_LIMIT),
        future: prev.future.slice(1),
      };
    });
  }, []);

  // Ctrl+Z 撤销 / Ctrl+Y 或 Ctrl+Shift+Z 重做；正在编辑段落时让浏览器自己处理输入框里的撤销
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          return;
        }
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const jumpToPage = useCallback((pageIndex: number) => {
    setEditsOpen(false);
    window.requestAnimationFrame(() => {
      document
        .getElementById(`pdf-page-${pageIndex}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const handleExport = useCallback(async () => {
    if (!source) return;
    const list = Object.values(edits);
    if (list.length === 0) return;
    setExporting(true);
    try {
      const out = await buildEditedPdf(source.bytes, list);
      const blob = new Blob([out as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const outName = `${source.name.replace(/\.pdf$/i, '')}-已修改.pdf`;
      const link = document.createElement('a');
      link.href = url;
      link.download = outName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(`已导出 ${outName}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : '未知错误';
      toast.error(`导出失败：${message}`);
    } finally {
      setExporting(false);
    }
  }, [source, edits]);

  const hasFiles = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer.types).includes('Files');

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) requestOpen(file);
  };

  const editList = Object.values(edits).sort(
    (a, b) => a.pageIndex - b.pageIndex || b.baseline - a.baseline,
  );
  const pageAvailable = Math.max(stageWidth - (stageWidth < 640 ? 24 : 72), 220);

  return (
    <div
      className="relative flex h-dvh flex-col overflow-hidden bg-background"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleFileInput}
      />

      <TopBar
        fileName={source?.name ?? null}
        pageCount={source?.pageSizes.length ?? 0}
        editCount={editList.length}
        exporting={exporting}
        canUndo={editState.past.length > 0}
        canRedo={editState.future.length > 0}
        insertMode={insertMode}
        onToggleInsert={handleToggleInsert}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onPickFile={pickFile}
        onRevertAll={handleRevertAll}
        onExport={() => void handleExport()}
      />

      <div className="flex min-h-0 flex-1">
        <div className="proof-mat relative flex min-w-0 flex-1 flex-col">
          {/* 高度固定的提示槽：放在滚动区外，切到格式工具条时页面不跳动，滚动时也始终可见 */}
          {source && (
            <div className="flex h-12 w-full shrink-0 items-center justify-center px-3 sm:px-8">
              {editorActive ? (
                <FormatBar
                  state={formatState}
                  onToggle={handleToggleFormat}
                  onColor={handleFormatColor}
                  onStepSize={handleStepSize}
                  hint={
                    pendingInsert
                      ? 'Enter 换行 · 点空白处完成 · Esc 取消'
                      : '拖选文字可加粗 / 斜体 / 下划线 · Enter 完成 · Esc 取消'
                  }
                />
              ) : insertMode ? (
                <div className="glass-pill flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-2xl px-3.5 py-1.5 text-center text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                    <Plus className="size-3.5 shrink-0" />
                    在页面上点一下要加字的位置，输入后点空白处完成 · Esc 取消
                  </span>
                  <span className="hidden h-3.5 w-px bg-slate-200 sm:block" aria-hidden />
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    字号
                    <select
                      value={insertSize}
                      onChange={(event) => setInsertSize(Number(event.target.value))}
                      className="h-6 rounded-lg border border-slate-200/85 bg-white/85 px-1.5 text-[11px] text-slate-700 outline-none transition-shadow focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/25"
                      aria-label="新增文字的字号"
                    >
                      {INSERT_SIZES.map((item) => (
                        <option key={item.pt} value={item.pt}>
                          {item.label}（{item.pt}pt）
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <div className="glass-pill flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-center text-[11.5px] text-slate-600">
                  <MousePointerClick className="size-3.5 shrink-0 text-primary" />
                  点进文字定位光标，拖选后可加粗 / 改字号字色 · Enter 完成 · 想另加一段点「加文字」
                </div>
              )}
            </div>
          )}
          <main ref={scrollRef} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
            {source ? (
              <div className="flex min-h-full flex-col items-center gap-5 px-3 pb-6 pt-4 sm:px-8 sm:pb-8 sm:pt-5">
                {source.pageSizes.map((size, index) => (
                  <PdfPageView
                    key={`${source.name}-${index}`}
                    doc={source.doc}
                    pageIndex={index}
                    pageSize={size}
                    availableWidth={pageAvailable}
                    dpr={dpr}
                    blocks={blocksByPage[index]}
                    blocksByPage={blocksByPage}
                    fonts={fonts}
                    inkByLine={inkByLine}
                    edits={edits}
                    editing={editing}
                    insertMode={insertMode}
                    insertSize={insertSize}
                    pendingInsert={pendingInsert}
                    onBlocks={handleBlocks}
                    onFonts={handleFonts}
                    onInk={handleInk}
                    onSelectBlock={handleSelectBlock}
                    onCancelEdit={handleCancelEdit}
                    onApplyEdit={handleApplyEdit}
                    onInsertPoint={handleInsertPoint}
                    onSelectInsert={handleSelectInsert}
                    onCommitInsert={handleCommitInsert}
                    onCancelInsert={handleCancelInsert}
                  />
                ))}
                <div className="h-4 shrink-0" />
              </div>
            ) : (
              <EmptyState loading={loading} dragging={dragging} onPick={pickFile} />
            )}

            {loading && source && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/[0.08] backdrop-blur-[2px]">
                <div className="glass-panel flex items-center gap-2.5 rounded-2xl px-5 py-3 text-[13px] font-medium text-slate-700">
                  <Loader2 className="size-4 animate-spin text-primary" />
                  正在打开 PDF…
                </div>
              </div>
            )}
          </main>
        </div>

        {source && (
          <aside className="hidden w-[312px] shrink-0 flex-col border-l border-slate-200/70 bg-white/58 backdrop-blur-xl supports-[backdrop-filter]:bg-white/52 md:flex">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 px-4 py-3.5">
              <div className="min-w-0">
                <h2 className="text-[13px] font-semibold tracking-tight text-slate-800">改动清单</h2>
                <p className="mt-0.5 text-[10.5px] text-muted-foreground/85">点一条可跳到对应页</p>
              </div>
              <span className="shrink-0 rounded-full border border-slate-200/80 bg-white/75 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                {editList.length} 处
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <EditList edits={editList} onRevert={handleRevert} onJump={jumpToPage} />
            </div>
            <div className="border-t border-slate-200/70 bg-white/35 px-4 py-3 text-[10.5px] leading-relaxed text-muted-foreground/85">
              改动保留在当前页面里，Ctrl+Z 可撤销，导出前请不要关闭或刷新标签页。
            </div>
          </aside>
        )}
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-slate-900/[0.07] backdrop-blur-[3px]">
          <div className="glass-panel flex items-center gap-2.5 rounded-2xl px-5 py-3 text-sm font-medium text-primary">
            <FileUp className="size-4" />
            松开鼠标打开这份 PDF
          </div>
        </div>
      )}

      {source && (
        <AlertDialog
          open={pendingFile !== null}
          onOpenChange={(open) => {
            if (!open) setPendingFile(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>换文件会清掉当前 {editList.length} 处改动？</AlertDialogTitle>
              <AlertDialogDescription>
                当前 PDF 的改动不会带入新文件；如果需要保留，请先取消并导出 PDF。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  const next = pendingFile;
                  setPendingFile(null);
                  if (next) void openFile(next);
                }}
              >
                打开新文件
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {source && (
        <Sheet open={editsOpen} onOpenChange={setEditsOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              className="fixed bottom-5 right-4 z-40 inline-flex h-10 items-center gap-1.5 rounded-2xl border border-white/25 bg-primary/[0.94] px-4 text-[13px] font-medium text-primary-foreground shadow-[0_2px_4px_rgba(15,23,42,0.12),0_12px_26px_-10px_hsl(6_68%_48%_/_0.65)] backdrop-blur-md md:hidden"
            >
              <ListChecks className="size-4" />
              改动 {editList.length}
            </button>
          </SheetTrigger>
          <SheetContent side="right" className="flex w-[86vw] max-w-sm flex-col gap-0 border-slate-200/75 bg-white/88 p-0 backdrop-blur-xl">
            <SheetHeader className="border-b border-slate-200/70 px-4 py-4">
              <SheetTitle className="text-[15px] font-semibold tracking-tight">改动清单</SheetTitle>
              <SheetDescription className="text-xs">
                共 {editList.length} 处，点一条可跳到对应页。
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <EditList edits={editList} onRevert={handleRevert} onJump={jumpToPage} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
