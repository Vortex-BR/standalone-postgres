import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DrilldownPanelProps extends React.HTMLAttributes<HTMLElement> {
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  description?: string;
  footer?: React.ReactNode;
  open: boolean;
  onClose: () => void;
  title: string;
}

export function DrilldownPanel({
  actions,
  children,
  className,
  description,
  footer,
  open,
  onClose,
  title,
  ...props
}: DrilldownPanelProps) {
  const panelRef = React.useRef<HTMLElement>(null);

  const releaseFocus = React.useCallback(() => {
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && panelRef.current?.contains(activeElement)) {
      activeElement.blur();
    }
  }, []);

  const handleClose = () => {
    releaseFocus();
    onClose();
  };

  React.useLayoutEffect(() => {
    if (!open) {
      releaseFocus();
    }
  }, [open, releaseFocus]);

  const inertProps = !open
    ? ({ inert: "" } as React.HTMLAttributes<HTMLElement> & { inert: string })
    : {};

  return (
    <section
      ref={panelRef}
      {...inertProps}
      className={cn(
        "absolute inset-0 z-20 flex flex-col bg-background shadow-2xl shadow-black/50 transition-transform duration-300 ease-out",
        open ? "translate-x-0" : "pointer-events-none translate-x-full",
        className,
      )}
      {...props}
    >
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-card/70 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 rounded-lg text-muted-foreground hover:bg-white/10 hover:text-white"
            onClick={handleClose}
            aria-label="Voltar"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-bold text-white">{title}</h2>
            {description && <p className="mt-1 truncate text-sm text-muted-foreground">{description}</p>}
          </div>
        </div>
        {actions}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>

      {footer && (
        <footer className="shrink-0 border-t border-white/10 bg-card/70 p-5">
          {footer}
        </footer>
      )}
    </section>
  );
}
