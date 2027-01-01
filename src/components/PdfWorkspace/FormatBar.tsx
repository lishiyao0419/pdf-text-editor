import { Bold, Italic, Minus, Plus, Underline } from 'lucide-react';
import { FORMAT_COLORS, rgbToHex, type IActiveFormat } from '@/lib/rich-edit';
import { cn } from '@/lib/utils';

interface FormatBarProps {
  state: IActiveFormat;
  onToggle: (cmd: 'bold' | 'italic' | 'underline') => void;
  onColor: (hex: string) => void;
  onStepSize: (dir: 1 | -1) => void;
  hint: string;
}

/** 编辑态下的格式工具条：先选中文字（或定位光标），再点这里调格式；按下按钮不会让编辑框失焦 */
export default function FormatBar({ state, onToggle, onColor, onStepSize, hint }: FormatBarProps) {
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  const sizeLabel = Number.isInteger(state.sizePt) ? String(state.sizePt) : state.sizePt.toFixed(1);
  const activeHex = state.color ? rgbToHex(state.color) : null;

  const toggleClass = (active: boolean) =>
    cn(
      'inline-flex size-7 items-center justify-center rounded-lg text-slate-600 transition-all hover:bg-slate-900/[0.055] hover:text-foreground active:scale-[0.96]',
      active &&
        'bg-primary/[0.1] text-primary shadow-[inset_0_0_0_1px_hsl(6_68%_48%_/_0.18)] hover:bg-primary/[0.14] hover:text-primary',
    );

  return (
    <div className="glass-pill flex max-h-11 max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-1 rounded-2xl px-2 py-1.5 text-xs">
      <div className="flex items-center gap-0.5" role="group" aria-label="文字样式">
        <button
          type="button"
          title="加粗 (Ctrl+B)"
          aria-label="加粗"
          aria-pressed={state.bold}
          onMouseDown={keepFocus}
          onClick={() => onToggle('bold')}
          className={toggleClass(state.bold)}
        >
          <Bold className="size-3.5" />
        </button>
        <button
          type="button"
          title="斜体 (Ctrl+I)"
          aria-label="斜体"
          aria-pressed={state.italic}
          onMouseDown={keepFocus}
          onClick={() => onToggle('italic')}
          className={toggleClass(state.italic)}
        >
          <Italic className="size-3.5" />
        </button>
        <button
          type="button"
          title="下划线 (Ctrl+U)"
          aria-label="下划线"
          aria-pressed={state.underline}
          onMouseDown={keepFocus}
          onClick={() => onToggle('underline')}
          className={toggleClass(state.underline)}
        >
          <Underline className="size-3.5" />
        </button>
      </div>

      <span className="h-4 w-px bg-slate-200/90" aria-hidden />

      <div
        className="flex items-center gap-0.5 rounded-[10px] bg-slate-900/[0.045] p-0.5"
        role="group"
        aria-label="字号"
      >
        <button
          type="button"
          title="缩小字号"
          aria-label="缩小字号"
          onMouseDown={keepFocus}
          onClick={() => onStepSize(-1)}
          className="inline-flex size-6 items-center justify-center rounded-[7px] text-slate-600 transition-all hover:bg-white hover:text-foreground hover:shadow-xs active:scale-[0.96]"
        >
          <Minus className="size-3" />
        </button>
        <span className="w-10 text-center font-mono text-[11px] font-medium text-slate-600" title="当前字号">
          {sizeLabel}pt
        </span>
        <button
          type="button"
          title="放大字号"
          aria-label="放大字号"
          onMouseDown={keepFocus}
          onClick={() => onStepSize(1)}
          className="inline-flex size-6 items-center justify-center rounded-[7px] text-slate-600 transition-all hover:bg-white hover:text-foreground hover:shadow-xs active:scale-[0.96]"
        >
          <Plus className="size-3" />
        </button>
      </div>

      <span className="h-4 w-px bg-slate-200/90" aria-hidden />

      <div className="flex items-center gap-1.5 px-1" role="group" aria-label="文字颜色">
        {FORMAT_COLORS.map((c) => {
          const hex = rgbToHex(c.rgb);
          const active = activeHex === hex;
          return (
            <button
              key={hex}
              type="button"
              title={`字色：${c.name}`}
              aria-label={`字色：${c.name}`}
              aria-pressed={active}
              onMouseDown={keepFocus}
              onClick={() => onColor(hex)}
              className={cn(
                'size-4 rounded-full border border-black/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_1px_2px_rgba(15,23,42,0.12)] transition-transform hover:scale-110',
                active && 'ring-2 ring-primary/75 ring-offset-2 ring-offset-white',
              )}
              style={{ backgroundColor: `rgb(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]})` }}
            />
          );
        })}
      </div>

      <span className="hidden text-[10.5px] text-muted-foreground/90 lg:inline">{hint}</span>
    </div>
  );
}
