import "@mantine/core/styles.css";
import "mantine-react-table/styles.css";

import { useMemo, useState } from "react";
import { MRT_Table, useMantineReactTable } from "mantine-react-table";
import clsx from "clsx";
import styles from "./SourceBreakdownTable.module.css";
import { getSourceColor, formatSourceName } from "./helper";

export const SourceBreakdownTable = ({
  data = [],
  activeSource,
  onRowSelect,
}) => {
  const [sorting, setSorting] = useState([]);

  const columns = useMemo(
    () => [
      {
        accessorKey: "source",
        header: "Source",
        Cell: ({ cell }) => {
          const rawValue = cell.getValue();

          return (
            <span className={styles.sourceCell}>
              <span
                className={styles.sourceDot}
                style={{
                  background: getSourceColor(formatSourceName(rawValue)),
                }}
              />
              {formatSourceName(rawValue)}
            </span>
          );
        },
      },
      { accessorKey: "total", header: "Total" },
      { accessorKey: "hired", header: "Hired" },
      {
        accessorKey: "conversionRate",
        header: "Conv.",
        Cell: ({ cell }) => `${cell.getValue()}%`,
      },
    ],
    [],
  );

  const table = useMantineReactTable({
    columns,
    data,
    layoutMode: "semantic",

    enableColumnActions: false,
    enableColumnFilters: false,
    enablePagination: false,

    enableSorting: true,
    enableSortingIndicators: false,
    enableMultiSort: false,
    enableColumnResizing: false,

    onSortingChange: setSorting,
    state: { sorting },

    mantineTableBodyRowProps: ({ row }) => ({
      onClick: () => onRowSelect?.(row.original.source),
      className: row.original.source === activeSource ? styles.activeRow : "",
    }),

    mantineTableHeadCellProps: {
      style: {
        textTransform: "uppercase",
        color: "#868e96",
        fontSize: "12px",
        padding: "10px 8px",
        width: "auto",
        whiteSpace: "nowrap",
        minWidth: 0,
      },
    },

    mantineTableBodyCellProps: {
      style: {
        padding: "10px 8px",
        cursor: "pointer",
        width: "auto",
        whiteSpace: "nowrap",
        minWidth: 0,
      },
    },

    mantineTableProps: {
      className: clsx(styles.table),
      highlightOnHover: false,
      withColumnBorders: false,
      withRowBorders: true,
      withTableBorder: false,
      style: { width: "100%" },
    },

    mantineTableContainerProps: {
      style: {
        width: "100%",
        display: "block",
      },
    },
  });

  return (
    <div className={styles.tableWrapper}>
      <MRT_Table table={table} />
    </div>
  );
};
