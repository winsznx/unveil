import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface TableColumn<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** The column used as each mobile card's heading. Exactly one column should set this. */
  primary?: boolean;
  /** Omit this column from mobile cards. */
  hideOnMobile?: boolean;
  align?: "start" | "end";
  className?: string;
}

export interface TableProps<Row> {
  /** Describes the table for assistive technology. */
  caption: string;
  /** Keep the caption for screen readers only. Defaults to true. */
  captionHidden?: boolean;
  columns: readonly TableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  /** Rendered instead of the table when `rows` is empty, e.g. an EmptyState. */
  empty?: ReactNode;
  className?: string;
}

/**
 * Renders a semantic table at 768px and wider, and a list of cards below it.
 * Server-safe: cell renderers run wherever the Table is rendered.
 */
export function Table<Row>({
  caption,
  captionHidden = true,
  columns,
  rows,
  getRowKey,
  empty,
  className,
}: TableProps<Row>): ReactElement {
  if (rows.length === 0 && empty !== undefined) return <>{empty}</>;

  const primaryColumn = columns.find((column) => column.primary) ?? columns[0];
  const detailColumns = columns.filter((column) => column !== primaryColumn && !column.hideOnMobile);

  return (
    <div className={className}>
      <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
        <table className="w-full border-collapse text-left text-[0.9375rem]">
          <caption className={cn(captionHidden ? "sr-only" : "px-4 py-3 text-left font-semibold text-ink")}>
            {caption}
          </caption>
          <thead>
            <tr className="border-b border-line bg-sunken/60">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    "px-4 py-2.5 text-sm font-medium text-muted",
                    column.align === "end" && "text-right",
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={getRowKey(row)} className="border-b border-line last:border-b-0">
                {columns.map((column) => {
                  const Cell = column === primaryColumn ? "th" : "td";
                  return (
                    <Cell
                      key={column.key}
                      scope={column === primaryColumn ? "row" : undefined}
                      className={cn(
                        "px-4 py-3 align-middle text-ink",
                        column === primaryColumn && "font-medium",
                        column.align === "end" && "text-right",
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label={caption} className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <li key={getRowKey(row)} className="rounded-xl border border-line bg-surface p-4">
            {primaryColumn && <div className="font-medium text-ink">{primaryColumn.cell(row)}</div>}
            {detailColumns.length > 0 && (
              <dl className="mt-3 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                {detailColumns.map((column) => (
                  <div key={column.key} className="contents">
                    <dt className="text-muted">{column.header}</dt>
                    <dd className="min-w-0 text-ink">{column.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
