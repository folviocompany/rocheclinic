'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export function useModalFocus(
  dialog: RefObject<HTMLElement | null>,
  onClose: () => void,
  pending: boolean,
) {
  const closeRef = useRef(onClose);
  const pendingRef = useRef(pending);

  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => { pendingRef.current = pending; }, [pending]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current;
    const initial = node?.querySelector<HTMLElement>('[data-autofocus]')
      ?? node?.querySelector<HTMLElement>(FOCUSABLE)
      ?? node;
    initial?.focus();

    function keyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !pendingRef.current) {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const focusable = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        event.preventDefault();
        node.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', keyDown);
    return () => {
      window.removeEventListener('keydown', keyDown);
      previousFocus?.focus();
    };
  }, [dialog]);
}
