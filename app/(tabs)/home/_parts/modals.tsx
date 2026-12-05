'use client';
import React from 'react';
import { ArrowRight, Loader2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Chip } from '@/components/rookie/ui';
import { CLASS_OPTIONS, EXAM_OPTIONS } from './constants';

export { PhoneRequiredModal } from '@/components/rookie/PhoneRequiredModal';

const dialogCls = 'gap-0 rounded-card bg-card p-0 sm:max-w-md';
const labelCls = 'mb-2 block text-meta font-semibold uppercase tracking-[0.06em] text-muted-foreground';

/* ── Profile completion (class + exam) ── */
export function ProfileModal({ open, cl, setcl, exam, setExam, saving, onSave, onSkip }: {
  open: boolean; cl: string; setcl: (v: string) => void; exam: string; setExam: (v: string) => void;
  saving: boolean; onSave: () => void; onSkip: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onSkip(); }} disablePointerDismissal>
      <DialogContent className={dialogCls} showCloseButton={false}>
        <div className="p-6">
          <DialogHeader className="gap-1">
            <span className="flex items-center gap-2 text-muted-foreground"><UserRound className="size-[18px]" /></span>
            <DialogTitle className="text-heading font-semibold tracking-[-0.02em] text-foreground">Complete your profile</DialogTitle>
            <DialogDescription className="text-body-sm">Two quick details so we can set things up for you.</DialogDescription>
          </DialogHeader>

          <span className={`${labelCls} mt-6`}>Class</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Class">
            {CLASS_OPTIONS.map((g) => (
              <Chip key={g} active={cl === g} onClick={() => setcl(g)} className="h-9 px-4">{g}</Chip>
            ))}
          </div>

          <span className={`${labelCls} mt-5`}>Target exam</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Target exam">
            {EXAM_OPTIONS.map((e) => (
              <Chip key={e} active={exam === e} onClick={() => setExam(e)} className="h-9 px-4">{e}</Chip>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 rounded-b-[16px] bg-muted px-6 py-4">
          <Button variant="ghost" className="h-10 rounded-control px-4" onClick={onSkip}>Skip</Button>
          <Button className="h-10 rounded-control px-5" onClick={onSave} disabled={saving}>
            {saving ? <><Loader2 className="animate-spin" /> Saving…</> : <>Continue <ArrowRight /></>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
