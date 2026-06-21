import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"

const Popover = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { open: boolean; onOpenChange: (open: boolean) => void; trigger: React.ReactNode; align?: "left" | "right" }
>(({ className, open, onOpenChange, trigger, children, align = "right", ...props }, ref) => {
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [alignment, setAlignment] = React.useState(align);
  const [coords, setCoords] = React.useState({ top: 0, left: 0, width: 0 });

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node) && 
          contentRef.current && !contentRef.current.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };

    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      
      if (popoverRef.current) {
        const rect = popoverRef.current.getBoundingClientRect();
        setCoords({
          top: rect.bottom + window.scrollY,
          left: rect.left + window.scrollX,
          width: rect.width
        });
      }

      // Check for overflow and adjust alignment
      // We need to wait for the next frame to get the content's dimensions
      requestAnimationFrame(() => {
        if (contentRef.current && popoverRef.current) {
          const contentRect = contentRef.current.getBoundingClientRect();
          const triggerRect = popoverRef.current.getBoundingClientRect();
          const viewportWidth = window.innerWidth;

          if (align === "right") {
            // Default: right edges aligned. Content expands to the left.
            // Check if left edge of content would go off screen
            if (triggerRect.right - contentRect.width < 0) {
              setAlignment("left");
            } else {
              setAlignment("right");
            }
          } else {
            // Default: left edges aligned. Content expands to the right.
            // Check if right edge of content would go off screen
            if (triggerRect.left + contentRect.width > viewportWidth) {
              setAlignment("right");
            } else {
              setAlignment("left");
            }
          }
        }
      });
    } else {
      setAlignment(align);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open, onOpenChange, align]);

  const popoverContent = open ? (
    <div
      ref={contentRef}
      style={{
        position: 'absolute',
        top: `${coords.top}px`,
        left: alignment === "right" 
          ? `${coords.left + coords.width - 288}px` // 288 is w-72 (72 * 4)
          : `${coords.left}px`,
        zIndex: 9999,
      }}
      className={cn(
        "mt-2 w-72 rounded-xl border border-white/10 bg-black/90 backdrop-blur-xl p-4 text-white shadow-2xl outline-none animate-in fade-in-0 zoom-in-95",
        className
      )}
      {...props}
    >
      {children}
    </div>
  ) : null;

  return (
    <div className="relative inline-block" ref={popoverRef}>
      <div onClick={() => onOpenChange(!open)} className="cursor-pointer">{trigger}</div>
      {open && createPortal(popoverContent, document.body)}
    </div>
  )
})
Popover.displayName = "Popover"

export { Popover }
