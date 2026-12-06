import { useEffect, useRef } from 'react';

export function useDialogClose(onClose, dialogRef) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getDialog = () => dialogRef.current || document.querySelector('[role="dialog"]');
    const dialog = getDialog();
    const isolatedSiblings = [];
    let branch = dialog;
    while (branch?.parentElement && branch !== document.body) {
      const parent = branch.parentElement;
      for (const sibling of parent.children) {
        if (sibling === branch) continue;
        isolatedSiblings.push({
          element: sibling,
          inert: sibling.inert,
          hadInert: sibling.hasAttribute('inert'),
          hadAriaHidden: sibling.hasAttribute('aria-hidden'),
          ariaHidden: sibling.getAttribute('aria-hidden'),
        });
        sibling.inert = true;
        sibling.setAttribute('inert', '');
        sibling.setAttribute('aria-hidden', 'true');
      }
      branch = parent;
    }
    const frame = window.requestAnimationFrame(() => {
      (dialog?.querySelector('[data-dialog-autofocus]:not([disabled])') || dialog?.querySelector('[autofocus]:not([disabled])') || dialog?.querySelector(selector))?.focus();
    });
    const handleKey = (event) => {
      if (event.key === 'Escape') return onCloseRef.current();
      const dialog = getDialog();
      if (event.key !== 'Tab' || !dialog) return;
      const elements = [...dialog.querySelectorAll(selector)].filter((element) => !element.hidden);
      if (!elements.length) return;
      const first = elements[0];
      const last = elements.at(-1);
      const focusOutside = !dialog.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || focusOutside)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || focusOutside)) { event.preventDefault(); first.focus(); }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
      for (const record of isolatedSiblings.reverse()) {
        record.element.inert = record.inert;
        if (record.hadInert) record.element.setAttribute('inert', '');
        else record.element.removeAttribute('inert');
        if (record.hadAriaHidden) record.element.setAttribute('aria-hidden', record.ariaHidden);
        else record.element.removeAttribute('aria-hidden');
      }
      previousFocus?.focus?.();
    };
  }, [dialogRef]);
}
