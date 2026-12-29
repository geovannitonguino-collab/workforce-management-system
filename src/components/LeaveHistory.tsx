import React, { useState, useEffect } from 'react';
import { toCsv } from '@/lib/csv';
import { Employee, LeaveRequest, MedicalProof } from '@/types/workforce';
import { getLeaveRequests, getMedicalProofs, getMedicalProofUrl } from '@/lib/store';
import { formatDate } from '@/lib/calculations';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { History, FileText, Eye, Calendar, Clock, X, Filter, Download, Loader2 } from 'lucide-react';
import { tr, useT } from '@/i18n';
import { leaveCategoryName, statusName } from '@/i18n/labels';

interface Props { employee: Employee; }

const catColors: Record<string, string> = {
  pto: 'bg-primary/10 text-primary', sick: 'bg-secondary/30 text-foreground',
  vacation: 'bg-success/15 text-success', personal: 'bg-[hsl(var(--break)/0.15)] text-foreground',
  family: 'bg-destructive/10 text-destructive', other: 'bg-muted text-muted-foreground',
};
const statusVariant: Record<string, 'default' | 'secondary' | 'destructive'> = {
  approved: 'default', pending: 'secondary', rejected: 'destructive',
};

const CATS = ['all', 'pto', 'sick', 'vacation', 'personal', 'family', 'other'] as const;
const STATS = ['all', 'pending', 'approved', 'rejected'] as const;

function exportCSV(requests: LeaveRequest[], name: string) {
  const rows = [
    [tr('lh.csv.category'), tr('lh.status'), tr('lh.start'), tr('lh.end'), tr('lh.hours'), tr('lh.csv.days'), tr('lh.csv.unpaid'), tr('lr.reason'), tr('lh.csv.submitted')],
    ...requests.map(r => [leaveCategoryName(r.category), statusName(r.status), formatDate(r.startDate), formatDate(r.endDate),
      r.hours, (r.hours/8).toFixed(1), r.unpaidHours, r.reason || '', formatDate(r.createdAt)])
  ];
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' })),
    download: `${tr('lh.csv.file')}-${name.replace(/\s+/g,'-').toLowerCase()}.csv`,
  });
  a.click();
}

export default function LeaveHistory({ employee }: Props) {
  const t = useT();
  const [all, setAll] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<LeaveRequest | null>(null);
  const [proofs, setProofs] = useState<MedicalProof[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState('all');
  const [filterStat, setFilterStat] = useState('all');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const reqs = await getLeaveRequests(employee.id);
      setAll(reqs);
      setLoading(false);
    })();
  }, [employee.id]);

  const requests = all.filter(r => {
    if (filterCat !== 'all' && r.category !== filterCat) return false;
    if (filterStat !== 'all' && r.status !== filterStat) return false;
    return true;
  });

  const handleSelect = async (req: LeaveRequest) => {
    setSelected(req);
    setProofs(await getMedicalProofs(req.id));
  };

  if (loading) return (
    <div className="stat-card flex items-center justify-center py-10">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  );

  if (all.length === 0) return (
    <div className="stat-card">
      <h3 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-4">
        <History className="h-5 w-5 text-primary" /> {t('lh.title')}
      </h3>
      <p className="text-sm text-muted-foreground text-center py-6">{t('lh.empty')}</p>
    </div>
  );

  return (
    <div className="stat-card scroll-mt-24" id="leave-history">
      <div className="flex items-center gap-2 mb-4">
        <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <History className="h-5 w-5 text-primary" /> {t('lh.title')}
        </h3>
        <span className="text-sm text-muted-foreground ml-1">({requests.length}/{all.length})</span>
        <Button variant="outline" size="sm" className="ml-auto h-7 text-xs gap-1" onClick={() => exportCSV(requests, employee.name)}>
          <Download className="h-3 w-3" /> CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="space-y-2 mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          {CATS.map(c => (
            <button key={c} onClick={() => setFilterCat(c)}
              className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${filterCat === c ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/50 text-muted-foreground border-border/50 hover:bg-muted'}`}>
              {c === 'all' ? t('lh.allTypes') : leaveCategoryName(c)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap pl-5">
          {STATS.map(s => (
            <button key={s} onClick={() => setFilterStat(s)}
              className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${filterStat === s ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/50 text-muted-foreground border-border/50 hover:bg-muted'}`}>
              {s === 'all' ? t('lh.allStatus') : statusName(s)}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="space-y-3">
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">{t('lh.noMatch')}</p>
        ) : requests.map(req => (
          <div key={req.id} onClick={() => handleSelect(req)}
            className="p-3.5 rounded-lg border border-border/50 bg-muted/30 hover:bg-muted/50 transition-colors cursor-pointer">
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${catColors[req.category]}`}>{leaveCategoryName(req.category)}</span>
              <Badge variant={statusVariant[req.status]} className="text-xs">{statusName(req.status)}</Badge>
            </div>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{formatDate(req.startDate)} — {formatDate(req.endDate)}</span>
              <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{req.hours}h ({(req.hours/8).toFixed(1)}d)</span>
            </div>
            {req.unpaidHours > 0 && <p className="text-xs text-destructive mt-1">{t('lh.unpaid', { hours: req.unpaidHours })}</p>}
            {req.resolutionNote && <p className="text-xs text-muted-foreground mt-1">{t('lh.response', { note: req.resolutionNote })}</p>}
          </div>
        ))}
      </div>

      {/* Detail dialog */}
      <Dialog open={!!selected} onOpenChange={o => !o && setSelected(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t('lh.details')}</DialogTitle></DialogHeader>
          {selected && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><p className="text-muted-foreground">{t('lr.category')}</p><p className="font-medium">{leaveCategoryName(selected.category)}</p></div>
                <div><p className="text-muted-foreground">{t('lh.status')}</p><Badge variant={statusVariant[selected.status]}>{statusName(selected.status)}</Badge></div>
                <div><p className="text-muted-foreground">{t('lh.start')}</p><p className="font-medium">{formatDate(selected.startDate)}</p></div>
                <div><p className="text-muted-foreground">{t('lh.end')}</p><p className="font-medium">{formatDate(selected.endDate)}</p></div>
                <div><p className="text-muted-foreground">{t('lh.hours')}</p><p className="font-medium">{t('lh.hoursDays', { hours: selected.hours, days: (selected.hours/8).toFixed(1) })}</p></div>
                <div><p className="text-muted-foreground">{t('lh.payment')}</p>
                  <p className="font-medium">{selected.unpaidHours > 0
                    ? <span className="text-destructive">{t('lh.unpaid', { hours: selected.unpaidHours })}</span>
                    : <span className="text-success">{t('lh.fullyPaid')}</span>}</p>
                </div>
              </div>
              {selected.reason && <div><p className="text-sm text-muted-foreground mb-1">{t('lr.reason')}</p><p className="text-sm bg-muted/50 p-2.5 rounded-lg">{selected.reason}</p></div>}
              {selected.resolutionNote && <div><p className="text-sm text-muted-foreground mb-1">{t('lh.responseLabel')}</p><p className="text-sm bg-muted/50 p-2.5 rounded-lg">{selected.resolutionNote}</p></div>}
              <p className="text-xs text-muted-foreground">{t('lh.submitted', { date: formatDate(selected.createdAt) })}</p>
              {proofs.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-2 flex items-center gap-1.5"><FileText className="h-4 w-4 text-primary" /> {t('lh.certificates', { n: proofs.length })}</p>
                  <div className="space-y-2">
                    {proofs.map(p => (
                      <div key={p.id} className="flex items-center justify-between p-2.5 rounded-lg bg-muted/50">
                        <div><p className="text-sm font-medium truncate">{p.fileName}</p><p className="text-xs text-muted-foreground">{formatDate(p.uploadedAt)}</p></div>
                        <Button variant="ghost" size="icon" aria-label={t('mp.view')} className="h-7 w-7" onClick={async () => { try { setPreview(await getMedicalProofUrl(p)); } catch { alert(t('lh.openFailed')); } }}><Eye className="h-3.5 w-3.5" /></Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* PDF preview overlay */}
      {preview && (
        <div className="fixed inset-0 z-[60] bg-foreground/50 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-card rounded-xl shadow-lg max-w-3xl w-full max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h4 className="font-semibold">{t('lh.preview')}</h4>
              <Button variant="ghost" size="icon" onClick={() => setPreview(null)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <iframe src={preview} className="w-full h-[60vh] rounded-lg border border-border" title={t('lh.preview')} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
