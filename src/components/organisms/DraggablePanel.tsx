import React, { ReactNode, useLayoutEffect, useRef } from "react";
import { useDraggableWindow } from "../../hooks";
import { GripHorizontal, X, Minimize2 } from "lucide-react";

export interface DraggablePanelProps {
  title: string;
  children: ReactNode;
  isVisible: boolean;
  onToggleVisible: () => void;
  onClose?: () => void;
  collapsedContent?: ReactNode;
  initialPosition?: { x: number; y: number };
  anchor?: "center" | "top-left" | "top-right" | "bottom-right";
  maxHeight?: string;
  className?: string;
  contentClassName?: string;
  showControls?: boolean;
}

export const DraggablePanel: React.FC<DraggablePanelProps> = ({
  title,
  children,
  isVisible,
  onToggleVisible,
  onClose,
  collapsedContent,
  initialPosition,
  anchor = (initialPosition?.x ?? 0) === 0 ? "center" : "top-left",
  maxHeight,
  className = "",
  contentClassName = "",
  showControls = true,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const isCenterAnchored = anchor === "center";
  const {
    position,
    isDragged,
    clampPositionToViewport,
    clearDragState,
    handleMouseDown,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  } = useDraggableWindow({
    initialPosition,
    elementRef: panelRef,
  });

  const centerX = isCenterAnchored ? "left-1/2 -translate-x-1/2" : "";
  const positionStyle =
    anchor === "bottom-right"
      ? {
          right: `${16 - position.x}px`,
          bottom: `${16 - position.y}px`,
          transform: "none",
        }
      : anchor === "top-right"
        ? {
            right: `${16 - position.x}px`,
            top: `${16 + position.y}px`,
            transform: "none",
          }
      : isCenterAnchored
        ? {
            top: `${position.y}px`,
            marginLeft: `${position.x}px`,
          }
        : {
            left: `${position.x}px`,
            top: `${position.y}px`,
            transform: "none",
          };
  const defaultMaxPanelHeight =
    anchor === "bottom-right" || anchor === "top-right"
      ? "calc(100vh - 1rem)"
      : `max(48px, calc(100vh - ${Math.max(position.y, 0) + 8}px))`;
  const widthClassName =
    anchor === "bottom-right" || anchor === "top-right"
      ? "max-w-sm"
      : "max-w-sm md:max-w-md lg:max-w-lg";

  useLayoutEffect(() => {
    clampPositionToViewport();
  }, [clampPositionToViewport, isVisible]);

  if (!isVisible && collapsedContent) {
    return (
      <div
        ref={panelRef}
        className={`fixed z-40 ${centerX}`}
        style={positionStyle}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <button
          type="button"
          onClick={(event) => {
            if (isDragged && event.detail !== 0) {
              event.preventDefault();
              clearDragState();
              return;
            }
            onToggleVisible();
          }}
          aria-label={`Restore ${title}`}
          className="drag-handle min-h-11 max-w-[calc(100vw-1rem)] cursor-pointer rounded-full text-left outline-none transition focus-visible:ring-2 focus-visible:ring-syntax-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
          style={{ touchAction: "none" }}
        >
          {collapsedContent}
        </button>
      </div>
    );
  }

  if (!isVisible) {
    return null;
  }

  return (
    <div
      ref={panelRef}
      className={`fixed z-40 ${centerX}`}
      style={positionStyle}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div
        className={`flex w-[calc(100vw-1rem)] ${widthClassName} min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-700/50 bg-slate-900/95 shadow-2xl backdrop-blur-md ${className}`}
        style={{
          maxWidth: "calc(100vw - 1rem)",
          maxHeight: maxHeight ?? defaultMaxPanelHeight,
        }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-700/50 px-4 py-3">
          <div
            className="drag-handle flex min-h-11 flex-1 cursor-move items-center gap-2"
            style={{ touchAction: "none" }}
          >
            <GripHorizontal
              className="h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <h3 className="font-bold text-white">{title}</h3>
          </div>
          {showControls && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearDragState();
                  onToggleVisible();
                }}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-700/50 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-syntax-cyan"
                aria-label={`Minimize ${title}`}
              >
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1 text-red-400 transition-colors hover:bg-red-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  aria-label={`Close ${title}`}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Content */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 ${contentClassName}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
