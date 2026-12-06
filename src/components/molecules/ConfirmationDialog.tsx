import * as AlertDialog from "@radix-ui/react-alert-dialog";

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  onOpenChange,
  onConfirm,
  onCloseAutoFocus,
}: ConfirmationDialogProps) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm" />
        <AlertDialog.Content className="glass-card fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-slate-700 p-5 shadow-2xl sm:p-6" onCloseAutoFocus={onCloseAutoFocus}>
          <AlertDialog.Title className="font-mono text-base font-bold text-slate-100">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-3 break-words font-mono text-xs leading-5 text-slate-400">{description}</AlertDialog.Description>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild>
              <button type="button" className="btn-secondary min-h-11 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-syntax-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950">
                {cancelLabel}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button type="button" className="btn-destructive min-h-11 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-syntax-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950" onClick={onConfirm}>
                {confirmLabel}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
