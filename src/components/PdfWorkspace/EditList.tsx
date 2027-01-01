import { PenLine, Undo2 } from 'lucide-react';
import type { IBlockEdit } from '@/lib/pdf-types';

interface EditListProps {
  edits: IBlockEdit[];
  onRevert: (blockId: string) => void;
  onJump: (pageIndex: number) => void;
}

export default function EditList({ edits, onRevert, onJump }: EditListProps) {
  if (edits.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
        <span className="grid size-11 place-items-center rounded-2xl border border-white/80 bg-white/70 text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.16)]">
          <PenLine className="size-4.5" />
        </span>
        <p className="mt-3.5 text-[13px] font-medium text-slate-700">还没有改动</p>
        <p className="mt-1.5 max-w-[220px] text-[11.5px] leading-5 text-muted-foreground">
          点进页面文字定位光标，拖选后可改字、删字、加粗、改字号字色；想凭空添一段，点顶栏「加文字」再点页面空白处。
        </p>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-2 p-3">
      {edits.map((edit, index) => (
        <li
          key={edit.blockId}
          className="group relative rounded-xl border border-slate-200/65 bg-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] transition-all hover:border-slate-200 hover:bg-white hover:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_18px_-12px_rgba(15,23,42,0.2)]"
        >
          <button
            type="button"
            onClick={() => onJump(edit.pageIndex)}
            className="flex w-full flex-col gap-1.5 rounded-xl px-3 py-2.5 pr-10 text-left"
          >
            <span className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-primary/[0.08] px-1 font-mono text-[10px] font-semibold text-primary">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>第 {edit.pageIndex + 1} 页</span>
              {edit.kind === 'insert' && (
                <span className="rounded-full bg-primary/10 px-1.5 py-px font-sans text-[10px] font-medium text-primary">
                  新增
                </span>
              )}
            </span>
            <span className="line-clamp-2 text-[13px] leading-5 text-slate-800">
              {edit.text || <span className="italic text-muted-foreground">（已清空）</span>}
            </span>
            {edit.kind !== 'insert' && (
              <span className="line-clamp-2 text-[11.5px] leading-4 text-slate-400 line-through decoration-slate-300">
                {edit.original}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onRevert(edit.blockId)}
            title="还原这处改动"
            aria-label="还原这处改动"
            className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-lg border border-transparent text-slate-400 transition-all hover:border-slate-200 hover:bg-white hover:text-primary hover:shadow-xs focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          >
            <Undo2 className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
