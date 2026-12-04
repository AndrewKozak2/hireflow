import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Tooltip } from "@mantine/core";
import classes from "./PipelineMinimap.module.css";

const MAP_WIDTH = 132;
const MAP_HEIGHT = 34;
const PADDING = 4;

/**
 * A small overview of the board, like Jira's: one block per column and a frame
 * for the part that is visible now. Clicking or dragging moves the board.
 * Shown only when the columns do not fit the screen.
 */
export function PipelineMinimap({ viewportRef, layoutKey }) {
  const [layout, setLayout] = useState(null);
  const dragRef = useRef(null);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const { scrollWidth, clientWidth, scrollLeft } = viewport;
    const origin = viewport.getBoundingClientRect().left - scrollLeft;
    const columns = [
      ...viewport.querySelectorAll("[data-pipeline-column]"),
    ].map((el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left - origin, width: rect.width };
    });
    setLayout({ scrollWidth, clientWidth, scrollLeft, columns });
  }, [viewportRef]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    measure();
    viewport.addEventListener("scroll", measure, { passive: true });
    // Watch the viewport and every column: collapsing or expanding a column
    // changes the board width without resizing the viewport itself.
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    viewport
      .querySelectorAll("[data-pipeline-column]")
      .forEach((column) => observer.observe(column));
    return () => {
      viewport.removeEventListener("scroll", measure);
      observer.disconnect();
    };
    // layoutKey changes when columns collapse/expand or cards move, so the
    // column elements are observed again.
  }, [viewportRef, measure, layoutKey]);

  if (!layout || layout.scrollWidth <= layout.clientWidth + 1) return null;

  const scale = (MAP_WIDTH - PADDING * 2) / layout.scrollWidth;
  const frameWidth = Math.max(layout.clientWidth * scale, 12);
  const frameLeft = PADDING + layout.scrollLeft * scale;

  // Scroll so that the given x on the map is the centre of the visible part.
  const scrollToMapX = (clientX, rect) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const x = clientX - rect.left - PADDING;
    viewport.scrollTo({ left: x / scale - layout.clientWidth / 2 });
  };

  const handlePointerDown = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = rect;
    scrollToMapX(event.clientX, rect);
  };
  const handlePointerMove = (event) => {
    if (dragRef.current) scrollToMapX(event.clientX, dragRef.current);
  };
  const handlePointerUp = (event) => {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <Tooltip label="Board overview: click or drag to scroll" withArrow>
      <Box
        className={classes.map}
        w={MAP_WIDTH}
        h={MAP_HEIGHT}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        role="scrollbar"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={layout.scrollWidth - layout.clientWidth}
        aria-valuenow={Math.round(layout.scrollLeft)}
      >
        {layout.columns.map((column, index) => (
          <span
            key={index}
            className={classes.column}
            style={{
              left: PADDING + column.left * scale,
              width: Math.max(column.width * scale - 2, 2),
            }}
          />
        ))}
        <span
          className={classes.frame}
          style={{ left: frameLeft, width: frameWidth }}
        />
      </Box>
    </Tooltip>
  );
}
