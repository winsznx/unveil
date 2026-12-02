"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface TabItem {
  id: string;
  label: string;
  /** Count shown beside the label, e.g. disclosures in this state. */
  count?: number;
  panel: ReactNode;
}

export interface TabsProps {
  /** Accessible name for the tab list, e.g. "Inbox filters". */
  label: string;
  tabs: readonly TabItem[];
  /** Controlled selected tab id. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  /**
   * "automatic" selects on arrow keys. Use "manual" when switching tabs triggers a
   * network request, so arrowing through does not fire one per tab.
   */
  activation?: "automatic" | "manual";
  className?: string;
}

export function Tabs({
  label,
  tabs,
  value,
  defaultValue,
  onValueChange,
  activation = "automatic",
  className,
}: TabsProps): ReactElement {
  const baseId = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultValue ?? tabs[0]?.id ?? "");
  const selectedId = value ?? uncontrolled;
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  function select(id: string): void {
    if (value === undefined) setUncontrolled(id);
    onValueChange?.(id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const lastIndex = tabs.length - 1;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = index === lastIndex ? 0 : index + 1;
    else if (event.key === "ArrowLeft") nextIndex = index === 0 ? lastIndex : index - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = lastIndex;
    if (nextIndex === null) return;

    event.preventDefault();
    const next = tabs[nextIndex];
    if (!next) return;
    tabRefs.current.get(next.id)?.focus();
    if (activation === "automatic") select(next.id);
  }

  const selected = tabs.find((tab) => tab.id === selectedId) ?? tabs[0];

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={label}
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1"
      >
        {tabs.map((tab, index) => {
          const isSelected = tab.id === selected?.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                if (node) tabRefs.current.set(tab.id, node);
                else tabRefs.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-[0.9375rem] font-medium whitespace-nowrap",
                isSelected
                  ? "border-primary text-ink"
                  : "border-transparent text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-semibold font-tabular",
                    isSelected ? "bg-primary-soft text-primary" : "bg-sunken text-muted",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${selected.id}`}
          aria-labelledby={`${baseId}-tab-${selected.id}`}
          tabIndex={0}
          className="pt-4 focus-visible:outline-offset-4"
        >
          {selected.panel}
        </div>
      )}
    </div>
  );
}
