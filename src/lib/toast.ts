import { toast as sonnerToast } from 'sonner';

/** 提示条自动关闭时长（毫秒） */
const TOAST_LIFETIME = 3200;

type ToastKind = 'success' | 'error' | 'info';

function emit(kind: ToastKind, message: string) {
  const id = sonnerToast[kind](message);
  // Sonner 的自动关闭计时在部分页面可见性变化场景下会暂停且不再恢复，
  // 这里用独立计时器兜底，确保每条提示都会按时收起，避免堆积。
  window.setTimeout(() => {
    sonnerToast.dismiss(id);
  }, TOAST_LIFETIME);
  return id;
}

export const toast = {
  success: (message: string) => emit('success', message),
  error: (message: string) => emit('error', message),
  info: (message: string) => emit('info', message),
};
