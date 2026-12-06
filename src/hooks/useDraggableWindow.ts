import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

export interface Position {
  x: number;
  y: number;
}

export interface UseDraggableWindowOptions {
  initialPosition?: Position;
  dragThreshold?: number;
  elementRef?: RefObject<HTMLElement | null>;
  recoverableStrip?: number;
}

export interface UseDraggableWindowReturn {
  position: Position;
  isDragging: boolean;
  isDragged: boolean;
  handleMouseDown: (e: React.MouseEvent) => void;
  handleTouchStart: (e: React.TouchEvent) => void;
  handleTouchMove: (e: React.TouchEvent) => void;
  handleTouchEnd: () => void;
  clampPositionToViewport: () => void;
  clearDragState: () => void;
  resetPosition: () => void;
}

export const useDraggableWindow = (
  options: UseDraggableWindowOptions = {},
): UseDraggableWindowReturn => {
  const {
    initialPosition = { x: 0, y: 80 },
    dragThreshold = 5,
    elementRef,
    recoverableStrip = 48,
  } = options;

  const [position, setPosition] = useState<Position>(initialPosition);
  const [isDragging, setIsDragging] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    posX: number;
    posY: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const handleDragStart = useCallback(
    (clientX: number, clientY: number) => {
      const rect = elementRef?.current?.getBoundingClientRect();
      dragStartRef.current = {
        x: clientX,
        y: clientY,
        posX: position.x,
        posY: position.y,
        left: rect?.left ?? position.x,
        top: rect?.top ?? position.y,
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
      };
      setHasMoved(false);
      setIsDragging(true);
    },
    [elementRef, position],
  );

  const handleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      if (!dragStartRef.current) return;
      const dx = clientX - dragStartRef.current.x;
      const dy = clientY - dragStartRef.current.y;
      if (Math.abs(dx) > dragThreshold || Math.abs(dy) > dragThreshold) {
        setHasMoved(true);
      }
      const dragStart = dragStartRef.current;
      const nextPosition = { x: dragStart.posX + dx, y: dragStart.posY + dy };
      const viewportWidth =
        typeof window === "undefined" ? 0 : window.innerWidth;
      const viewportHeight =
        typeof window === "undefined" ? 0 : window.innerHeight;
      if (viewportWidth > 0) {
        const minLeft = recoverableStrip - dragStart.width;
        const maxLeft = viewportWidth - recoverableStrip;
        const nextLeft = Math.min(
          maxLeft,
          Math.max(minLeft, dragStart.left + dx),
        );
        nextPosition.x = dragStart.posX + nextLeft - dragStart.left;
      }
      if (viewportHeight > 0) {
        const minTop = recoverableStrip - dragStart.height;
        const maxTop = viewportHeight - recoverableStrip;
        const nextTop = Math.min(maxTop, Math.max(minTop, dragStart.top + dy));
        nextPosition.y = dragStart.posY + nextTop - dragStart.top;
      }

      setPosition(nextPosition);
    },
    [dragThreshold, recoverableStrip],
  );

  const handleDragEnd = useCallback(() => {
    dragStartRef.current = null;
    setIsDragging(false);
  }, []);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest(".drag-handle")) {
        e.preventDefault();
        handleDragStart(e.clientX, e.clientY);
      }
    },
    [handleDragStart],
  );

  useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e: MouseEvent) => handleDragMove(e.clientX, e.clientY);
    const onMouseUp = () => handleDragEnd();

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);

    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging, handleDragMove, handleDragEnd]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if ((e.target as HTMLElement).closest(".drag-handle")) {
        const t = e.touches[0];
        handleDragStart(t.clientX, t.clientY);
      }
    },
    [handleDragStart],
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const t = e.touches[0];
      handleDragMove(t.clientX, t.clientY);
    },
    [handleDragMove],
  );

  const clampPositionToViewport = useCallback(() => {
    if (typeof window === "undefined") return;
    const rect = elementRef?.current?.getBoundingClientRect();
    if (!rect) return;

    const minLeft = recoverableStrip - rect.width;
    const maxLeft = window.innerWidth - recoverableStrip;
    const minTop = recoverableStrip - rect.height;
    const maxTop = window.innerHeight - recoverableStrip;
    const nextLeft = Math.min(maxLeft, Math.max(minLeft, rect.left));
    const nextTop = Math.min(maxTop, Math.max(minTop, rect.top));
    const deltaX = nextLeft - rect.left;
    const deltaY = nextTop - rect.top;

    if (deltaX !== 0 || deltaY !== 0) {
      setPosition((current) => ({
        x: current.x + deltaX,
        y: current.y + deltaY,
      }));
    }
  }, [elementRef, recoverableStrip]);

  const resetPosition = useCallback(() => {
    setPosition(initialPosition);
    setHasMoved(false);
  }, [initialPosition]);

  const clearDragState = useCallback(() => {
    setHasMoved(false);
  }, []);

  return {
    position,
    isDragging,
    isDragged: hasMoved,
    handleMouseDown,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd: handleDragEnd,
    clampPositionToViewport,
    clearDragState,
    resetPosition,
  };
};
