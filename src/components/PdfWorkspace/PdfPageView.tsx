import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import BlockEditor from './BlockEditor';
import InsertEditor from './InsertEditor';
import { extractPageLines, type ITextContentLike } from '@/lib/extract-lines';
import { groupLinesIntoBlocks } from '@/lib/group-blocks';
import {
  blockBoxPx,
  editCoverRects,
  editPreviewPieces,
  fontFamilyFor,
} from '@/lib/line-geometry';
import { sampleLineInk } from '@/lib/sample-ink';
import type {
  IBlockEdit,
  ILineInk,
  IPageSize,
  IPendingInsert,
  IRun,
  ITextBlock,
} from '@/lib/pdf-types';

interface PdfPageViewProps {
  doc: PDFDocumentProxy;
  pageIndex: number;
  pageSize: IPageSize;
  availableWidth: number;
  dpr: number;
  blocks: ITextBlock[] | undefined;
  inkByLine: Record<string, ILineInk>;
  edits: Record<string, IBlockEdit>;
  editing: { blockId: string; point: { x: number; y: number } | null; clickCount: number } | null;
  insertMode: boolean;
  insertSize: number;
  pendingInsert: IPendingInsert | null;
  onBlocks: (pageIndex: number, blocks: ITextBlock[]) => void;
  onInk: (pageIndex: number, samples: Record<string, ILineInk>) => void;
  onSelectBlock: (blockId: string, point: { x: number; y: number }, clickCount: number) => void;
  onCancelEdit: () => void;
  onApplyEdit: (block: ITextBlock, runs: IRun[][], text: string) => Promise<void>;
  onInsertPoint: (pageIndex: number, x: number, baseline: number, width: number) => void;
  onSelectInsert: (blockId: string) => void;
  onCommitInsert: (runs: IRun[][], text: string) => Promise<void>;
  onCancelInsert: () => void;
}

const FALLBACK_BG: [number, number, number] = [255, 255, 255];
const FALLBACK_FG: [number, number, number] = [24, 24, 28];

/** 把一处改动排好版的富文本渲染成预览叠层（粗体 / 斜体 / 下划线 / 颜色 / 字号都照实显示） */
function renderEditPieces(edit: IBlockEdit, scale: number): ReactNode[] {
  return editPreviewPieces(edit, scale).map((piece) => (
    <span
      key={piece.key}
      className="pointer-events-none absolute whitespace-pre"
      style={{
        left: piece.left,
        bottom: piece.bottom,
        fontSize: piece.fontSize,
        lineHeight: 1,
        color: `rgb(${piece.color[0]}, ${piece.color[1]}, ${piece.color[2]})`,
        fontFamily: fontFamilyFor(piece.fontKey),
        fontWeight: piece.bold ? 700 : 400,
        fontStyle: piece.italic ? 'italic' : 'normal',
        // 改过的字统一带下划线：手动加的下划线是实线，其余用朱红波浪线标出改动
        textDecorationLine: 'underline',
        textDecorationStyle: piece.underline ? 'solid' : 'wavy',
        textDecorationColor: piece.underline
          ? `rgb(${piece.color[0]}, ${piece.color[1]}, ${piece.color[2]})`
          : 'var(--primary)',
        textDecorationThickness: piece.underline ? Math.max(piece.fontSize * 0.06, 1) : '1.5px',
        textUnderlineOffset: piece.underline ? Math.max(piece.fontSize * 0.12, 2) : 3,
      }}
    >
      {piece.text}
    </span>
  ));
}

export default function PdfPageView({
  doc,
  pageIndex,
  pageSize,
  availableWidth,
  dpr,
  blocks,
  inkByLine,
  edits,
  editing,
  insertMode,
  insertSize,
  pendingInsert,
  onBlocks,
  onInk,
  onSelectBlock,
  onCancelEdit,
  onApplyEdit,
  onInsertPoint,
  onSelectInsert,
  onCommitInsert,
  onCancelInsert,
}: PdfPageViewProps) {
  const scopeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  const scale = Math.min(Math.max(availableWidth / pageSize.width, 0.3), 1.5);
  const cssW = pageSize.width * scale;
  const cssH = pageSize.height * scale;

  // 滚动到附近才开始取文本与渲染，长文档不至于一上来就全部绘制
  useEffect(() => {
    const el = scopeRef.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { rootMargin: '700px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;

    const run = async () => {
      try {
        const page = await doc.getPage(pageIndex + 1);
        if (cancelled) return;

        if (!blocks) {
          const content = await page.getTextContent();
          if (cancelled) return;
          const lines = extractPageLines(pageIndex, content as unknown as ITextContentLike);
          onBlocks(pageIndex, groupLinesIntoBlocks(pageIndex, lines, pageSize.width));
          return;
        }

        const canvas = canvasRef.current;
        if (!canvas) return;
        const factor = Math.max(0.4, Math.min(dpr, 8192 / Math.max(cssH, 1)));
        const viewport = page.getViewport({ scale: scale * factor });
        const canvasW = Math.max(1, Math.floor(viewport.width));
        const canvasH = Math.max(1, Math.floor(viewport.height));
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const render = page.render({ canvas, canvasContext: ctx, viewport, background: '#ffffff' });
        task = render;
        await render.promise;
        if (cancelled) return;

        try {
          const image = ctx.getImageData(0, 0, canvasW, canvasH);
          const pxPerPt = canvasW / pageSize.width;
          const samples: Record<string, ILineInk> = {};
          for (const block of blocks) {
            for (const line of block.lines) {
              samples[line.id] = sampleLineInk(image, pxPerPt, pageSize.height, line);
            }
          }
          onInk(pageIndex, samples);
        } catch {
          // 颜色采样只是锦上添花，失败就沿用默认黑白
        }
        setFailed(false);
      } catch (err) {
        if (cancelled) return;
        const name = (err as { name?: string } | null)?.name ?? '';
        if (name === 'RenderingCancelledException') return;
        setFailed(true);
      }
    };
    void run();

    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageIndex, pageSize, scale, cssH, dpr, visible, blocks, onBlocks, onInk]);

  const insertEdits = Object.values(edits).filter(
    (edit) => edit.kind === 'insert' && edit.pageIndex === pageIndex,
  );
  const pendingHere =
    pendingInsert && pendingInsert.pageIndex === pageIndex ? pendingInsert : null;
  const overlayActive = insertMode && !pendingHere;

  const handleInsertClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const pxPt = (event.clientX - rect.left) / scale;
    const pyPt = (event.clientY - rect.top) / scale;
    const xPt = Math.min(Math.max(pxPt, 0), Math.max(pageSize.width - insertSize * 2, 0));
    const baselinePt = Math.min(
      Math.max(pageSize.height - pyPt - insertSize * 0.22, insertSize),
      pageSize.height - insertSize * 0.3,
    );
    const rightGap = Math.min(Math.max(xPt, 24), Math.max(pageSize.width * 0.12, 24));
    const widthPt = Math.max(pageSize.width - xPt - rightGap, insertSize * 4);
    onInsertPoint(pageIndex, xPt, baselinePt, widthPt);
  };

  return (
    <div id={`pdf-page-${pageIndex}`} className="flex scroll-mt-6 flex-col items-center gap-1">
      <div
        ref={scopeRef}
        className="relative bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_30px_-12px_rgba(15,23,42,0.17),0_24px_60px_-28px_rgba(15,23,42,0.2)] ring-1 ring-slate-900/[0.06]"
        style={{ width: cssW, height: cssH }}
      >
        <canvas
          ref={canvasRef}
          aria-label={`第 ${pageIndex + 1} 页`}
          className="block"
          style={{ width: cssW, height: cssH }}
        />
        {failed && (
          <div className="glass-panel absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
            这一页暂时无法预览，已提取到的文字仍可编辑并导出。
          </div>
        )}
        {blocks && blocks.length > 0 && (
          <div className="absolute inset-0">
            {blocks.map((block) => {
              const edit = edits[block.id];
              const firstLineInk = inkByLine[block.lines[0]?.id ?? ''];

              if (editing && editing.blockId === block.id) {
                return (
                  <BlockEditor
                    key={block.id}
                    block={block}
                    initialRuns={edit ? edit.runs : null}
                    initialText={edit ? edit.text : block.text}
                    initialPoint={editing.point}
                    clickCount={editing.clickCount}
                    scale={scale}
                    bg={firstLineInk?.bg ?? FALLBACK_BG}
                    fg={firstLineInk?.fg ?? FALLBACK_FG}
                    onCommit={(runs, text) => onApplyEdit(block, runs, text)}
                    onCancel={onCancelEdit}
                  />
                );
              }

              if (edit) {
                const coverRects = editCoverRects(edit, scale);
                const box = blockBoxPx(block, scale);
                return (
                  <div key={block.id}>
                    {coverRects.map((rect, index) => (
                      <div
                        key={`c-${index}`}
                        className="pointer-events-none absolute rounded-[2px]"
                        style={{
                          left: rect.left,
                          bottom: rect.bottom,
                          width: rect.width,
                          height: rect.height,
                          backgroundColor: `rgb(${edit.bg[0]}, ${edit.bg[1]}, ${edit.bg[2]})`,
                        }}
                      />
                    ))}
                    {renderEditPieces(edit, scale)}
                    <button
                      type="button"
                      onClick={(event) =>
                        onSelectBlock(
                          block.id,
                          { x: event.clientX, y: event.clientY },
                          event.detail,
                        )
                      }
                      title="点哪儿改哪儿：直接定位光标，拖选文字后可调格式"
                      aria-label={`已修改的段落：${edit.text.replace(/\n/g, ' ').slice(0, 40) || '已清空'}`}
                      className="absolute cursor-text rounded-[2px] focus-visible:outline-2 focus-visible:outline-primary"
                      style={{
                        left: box.left - 1,
                        bottom: box.bottom,
                        width: Math.max(box.width + 2, 10),
                        height: box.height,
                      }}
                    />
                  </div>
                );
              }

              const box = blockBoxPx(block, scale);
              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={(event) =>
                    onSelectBlock(block.id, { x: event.clientX, y: event.clientY }, event.detail)
                  }
                  title="点哪儿改哪儿：直接定位光标，拖选文字后可调格式"
                  aria-label={`编辑段落：${block.text.slice(0, 40)}`}
                  className="absolute cursor-text rounded-[2px] transition-colors hover:bg-primary/[0.06] focus-visible:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
                  style={{
                    left: box.left,
                    bottom: box.bottom,
                    width: box.width,
                    height: box.height,
                  }}
                />
              );
            })}
          </div>
        )}

        {/* 页面上新增的文字段落 */}
        {insertEdits.map((edit) => {
          if (pendingHere && pendingHere.blockId === edit.blockId) {
            return (
              <InsertEditor
                key={edit.blockId}
                x={pendingHere.x}
                baseline={pendingHere.baseline}
                size={pendingHere.size}
                width={pendingHere.width}
                pageHeight={pageSize.height}
                scale={scale}
                initialText={pendingHere.initialText ?? edit.text}
                initialRuns={pendingHere.initialRuns ?? edit.runs}
                onCommit={onCommitInsert}
                onCancel={onCancelInsert}
              />
            );
          }
          const topPx = (pageSize.height - (edit.baseline + edit.size * 0.93)) * scale;
          const boxW = Math.max((edit.x2 - edit.x) * scale, 16);
          const lastLine = edit.lines[edit.lines.length - 1];
          const boxH = lastLine
            ? (lastLine.drop + lastLine.size * 1.4) * scale
            : edit.size * scale;
          return (
            <div key={edit.blockId}>
              {renderEditPieces(edit, scale)}
              <button
                type="button"
                onClick={() => onSelectInsert(edit.blockId)}
                title="点击修改这段新增文字"
                aria-label={`新增文字：${edit.text.replace(/\n/g, ' ').slice(0, 40)}`}
                className="absolute cursor-text rounded-[2px] hover:bg-primary/[0.06] focus-visible:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
                style={{ left: edit.x * scale, top: topPx, width: boxW, height: boxH }}
              />
            </div>
          );
        })}

        {/* 新落笔、尚未提交的新增文字 */}
        {pendingHere && !pendingHere.blockId && (
          <InsertEditor
            key={`new-${pendingHere.pageIndex}-${pendingHere.x}-${pendingHere.baseline}`}
            x={pendingHere.x}
            baseline={pendingHere.baseline}
            size={pendingHere.size}
            width={pendingHere.width}
            pageHeight={pageSize.height}
            scale={scale}
            initialText={pendingHere.initialText ?? ''}
            initialRuns={pendingHere.initialRuns}
            onCommit={onCommitInsert}
            onCancel={onCancelInsert}
          />
        )}

        {/* 添加文字模式：点页面任意位置落笔 */}
        {overlayActive && (
          <div
            role="button"
            tabIndex={0}
            aria-label="点击页面上要加字的位置"
            title="点一下要加字的位置"
            onClick={handleInsertClick}
            className="absolute inset-0 z-40 cursor-text bg-primary/[0.045] outline-none ring-2 ring-inset ring-primary/35 transition-colors hover:bg-primary/[0.075]"
          />
        )}
      </div>
      <div className="select-none pb-2 pt-2.5 font-mono text-[10.5px] tracking-[0.2em] text-muted-foreground/65">
        — {pageIndex + 1} —
      </div>
    </div>
  );
}
