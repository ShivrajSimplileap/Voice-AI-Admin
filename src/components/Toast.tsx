import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'good' | 'bad' | 'info';

/** How long a toast stays (paused while hovered or focused). Errors stay longer to be read. */
const DURATION: Record<ToastTone, number> = { good: 5000, info: 6000, bad: 9000 };
const TITLE: Record<ToastTone, string> = { good: 'Done', info: 'Heads up', bad: 'Something went wrong' };
const ICON = { good: CheckCircle2, info: Info, bad: AlertTriangle };
const LEAVE_MS = 180;

/** The stack in the bottom-right corner, created once. */
function toaster(): HTMLElement {
  let el = document.querySelector<HTMLElement>('body > .ap-toaster');
  if (!el) {
    el = document.createElement('div');
    el.className = 'ap-toaster';
    document.body.appendChild(el);
  }
  return el;
}

/**
 * A floating message in the corner: an icon, a short title, the text, a close button and a bar
 * that runs down until it closes by itself. It shows while the page renders it; `onDismiss` clears
 * the page's state, on the close button or when the time runs out.
 */
export function Toast({ tone = 'good', children, onDismiss }: { tone?: ToastTone; children: ReactNode; onDismiss: () => void }) {
  const [host] = useState(toaster);
  const [leaving, setLeaving] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  const close = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(() => dismiss.current(), LEAVE_MS);
  };

  // A new message restarts the timer.
  const timerKey = typeof children === 'string' ? children : 'toast';
  const Icon = ICON[tone];

  return createPortal(
    <div className={`ap-toast is-${tone} ${leaving ? 'is-leaving' : ''}`} role={tone === 'bad' ? 'alert' : 'status'} aria-live={tone === 'bad' ? 'assertive' : 'polite'}>
      <span className="ap-toast-icon" aria-hidden>
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 pt-px">
        <div className="text-[13.5px] font-semibold text-ink">{TITLE[tone]}</div>
        <div className="mt-0.5 text-[13px] leading-[1.45] text-ink-2 [overflow-wrap:anywhere]">{children}</div>
      </div>
      <button type="button" className="ap-toast-x" onClick={close} aria-label="Dismiss">
        <X className="size-4" />
      </button>
      <span key={timerKey} className="ap-toast-bar" style={{ animationDuration: `${DURATION[tone]}ms` }} onAnimationEnd={close} aria-hidden />
    </div>,
    host
  );
}
