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
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
        <PenLine className="size-5 text-muted-foreground/70" />
        <p className="font-serif text-sm text-foreground">还没有改动</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          点进页面文字定位光标，拖选后可改字、删字、加粗、改字号字色；想凭空添一段，点顶栏「加文字」再点页面空白处。
        </p>
      </div>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {edits.map((edit, index) => (
        <li key={edit.blockId} className="group relative">
          <button
            type="button"
            onClick={() => onJump(edit.pageIndex)}
            className="flex w-full flex-col gap-1 py-3 pl-4 pr-11 text-left transition-colors hover:bg-accent/70"
          >
            <span className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
              <span className="text-primary">{String(index + 1).padStart(2, '0')}</span>
              <span>第 {edit.pageIndex + 1} 页</span>
              {edit.kind === 'insert' && (
                <span className="rounded-[2px] bg-primary/10 px-1 py-px font-sans text-[10px] font-medium text-primary">
                  新增
                </span>
              )}
            </span>
            <span className="line-clamp-2 text-sm text-foreground">
              {edit.text || <span className="italic text-muted-foreground">（已清空）</span>}
            </span>
            {edit.kind !== 'insert' && (
              <span className="line-clamp-2 text-xs text-muted-foreground line-through decoration-muted-foreground/60">
                {edit.original}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onRevert(edit.blockId)}
            title="还原这处改动"
            aria-label="还原这处改动"
            className="absolute right-2 top-3 inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          >
            <Undo2 className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
