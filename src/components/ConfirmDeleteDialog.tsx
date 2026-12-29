import React, { useState } from 'react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Loader2 } from 'lucide-react';
import { useT } from '@/i18n';

/**
 * Asks before deleting. Opens while `item` is set; Cancel has the initial focus.
 * While onConfirm runs, both buttons are disabled so a double click cannot delete twice.
 * The dialog closes when onConfirm finishes (even if it failed: the caller shows its own error).
 */
export default function ConfirmDeleteDialog({ item, title, onConfirm, onClose }: {
  item: React.ReactNode | null;
  title: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); onClose(); }
  };
  return (
    <AlertDialog open={item !== null} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p className="font-medium text-foreground">{item}</p>
              <p>{t('cd.cannotUndo')}</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={e => { e.preventDefault(); confirm(); }}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}{t('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
