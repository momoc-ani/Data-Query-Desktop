import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import type { Translate } from "./i18n";

/** Scroll document tabs while leaving the Objects tab and new-query button in place. */
export function WorkspaceTabStrip({ active, children, t }: {
  active: string;
  children: ReactNode;
  t: Translate;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [edges, setEdges] = useState({ left: false, right: false });

  /** Update the arrows after scrolling or resizing the tab strip. */
  function updateEdges() {
    const view = viewport.current;
    if (!view) return;
    const left = view.scrollLeft > 1;
    const right = view.scrollLeft + view.clientWidth < view.scrollWidth - 1;
    setEdges((current) => current.left === left && current.right === right ? current : { left, right });
  }

  useLayoutEffect(() => {
    const container = frame.current;
    const items = track.current;
    if (!container || !items) return;
    /** Compare against the full strip so showing the arrows cannot trap it in overflow. */
    function measure() {
      setOverflow(Boolean(container && items && items.offsetWidth > container.clientWidth));
      updateEdges();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(items);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const view = viewport.current;
    const selected = track.current?.querySelector('[role="tab"][aria-selected="true"]')?.parentElement;
    if (active && view && selected) {
      const area = view.getBoundingClientRect();
      const tab = selected.getBoundingClientRect();
      if (tab.left < area.left) view.scrollLeft += tab.left - area.left;
      else if (tab.right > area.right) view.scrollLeft += tab.right - area.right;
    }
    updateEdges();
  }, [active, overflow]);

  /** Move one tab-strip viewport in the requested direction without changing selection. */
  function scroll(direction: -1 | 1) {
    const view = viewport.current;
    if (view) view.scrollBy({ left: direction * view.clientWidth });
  }

  return <div className="workspace-tab-strip" ref={frame}>
    {overflow && <button type="button" className="tab-scroll" aria-label={t("scrollTabsLeft")}
      title={t("scrollTabsLeft")} disabled={!edges.left} onClick={() => scroll(-1)}><ChevronsLeft size={15} /></button>}
    <div ref={viewport} className="workspace-tab-viewport" onScroll={updateEdges}>
      <div ref={track} className="workspace-tab-track">{children}</div>
    </div>
    {overflow && <button type="button" className="tab-scroll" aria-label={t("scrollTabsRight")}
      title={t("scrollTabsRight")} disabled={!edges.right} onClick={() => scroll(1)}><ChevronsRight size={15} /></button>}
  </div>;
}
