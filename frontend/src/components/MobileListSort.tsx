import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Place mobile sorting beside the page size in the containing list toolbar. */
export function MobileListSort({ children, label = 'Sıralama' }: { children: ReactNode; label?: string }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setHost(anchor.current?.closest('.management-panel')?.querySelector('.management-mobile-sorting-slot') ?? null);
  }, []);
  const controls = <div className="staff-mobile-sort staff-sort-actions" aria-label={label}>{children}</div>;
  return <><span ref={anchor} hidden />{host ? createPortal(controls, host) : controls}</>;
}
