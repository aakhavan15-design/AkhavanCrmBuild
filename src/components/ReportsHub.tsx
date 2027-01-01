import { useLedgerBookScope } from '../hooks/useLedgerBookScope';
import { LedgerBookSourceSelect } from './finance/LedgerBookSourceSelect';
import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Users, Package, MapPin, Wallet, ShoppingCart, Activity,
  FileText, Target, Truck, RotateCcw, ClipboardList, Banknote, ArrowRight, Flame
} from 'lucide-react';
import type { Account, AppState, Invoice, NavigationTab, Payment } from '../types';
import { csvRows } from '../lib/tableEngine';
import { downloadCsv } from '../lib/browserExport';
import { cn, formatAppDate, toLocalDateISO } from '../lib/utils';
import { formatMoneyCompact, formatCount, formatPercent } from '../lib/format';
import { ExportMenuButton } from './ui/ExportMenuButton';
import { KpiCard } from './charts/KpiCard';
import { ChartCard } from './charts/ChartCard';
import { SectionHeader } from './charts/ReportPrimitives';
import { BarChart } from './charts/BarChart';
import { NeoLineChart } from './charts/NeoLineChart';
import { NeoDonutChart } from './charts/NeoDonutChart';
import { NeoGaugeChart } from './charts/NeoGaugeChart';
import { NeoHeatmapChart } from './charts/NeoHeatmapChart';
import { useTabParam } from '../hooks/useTabParam';
import { Button, Select } from './ui';
import { isReceivableInvoice } from '../services/agingBuckets';
import { useDataQuery } from '../hooks/useDataProvider';
import { useDataSyncStatus } from '../services/dataSyncController';
import { isDemoContext } from '../lib/dataTrust';
import { reconcileReceivables, resolveCustomerBalanceView } from '../lib/receivableReconciliation';
import { CreditorBalanceReview } from './reports/CreditorBalanceReview';
import { ReceivablesLifoPanel } from './reports/ReceivablesLifoPanel';
import { ProfitLossWidget } from './finance/ProfitLossWidget';
import { CashFlowPanel } from './finance/CashFlowPanel';
import { JournalCoveragePanel } from './finance/JournalCoveragePanel';
import { PurchaseCycleFollowUp } from './reports/PurchaseCycleFollowUp';
import { getActiveDataProvider } from '../services/dataProvider';
import type { CreditNoteEvidenceRow } from '../services/dataProvider';

interface ReportsHubProps {
  state: AppState;
  updateState: (updater: (draft: AppState) => AppState | void) => void;
  setActiveTab: (tab: NavigationTab) => void;
  canViewFinance: boolean;
  canViewPayments: boolean;
  canOpenJournalCoverage: boolean;
  canFollowUpJournalCoverage: boolean;
  canViewChurn: boolean;
  canCreateFollowUp: boolean;
  receivableAccounts: Account[];
}

type DomainId = 'sales' | 'distribution' | 'team' | 'inventory' | 'finance' | 'receivables';
type ReportInvoice = Invoice & { createdAt?: string; ownerId?: string; createdBy?: string };
type ReportPayment = Payment & { createdAt?: string; isDeleted?: boolean };

const REPORT_DEFS: {
  id: string;
  num: number;
  label: string;
  domain: DomainId;
  chart: 'line' | 'bar' | 'donut' | 'gauge' | 'progress' | 'leaderboard' | 'list' | 'heatmap' | 'ledger';
  heatmap?: boolean;
  icon: React.ReactNode;
}[] = [
  { id: 'sales-perf', num: 1, label: 'عملکرد فروش و اهداف', domain: 'sales', chart: 'gauge', heatmap: true, icon: <Target size={22} /> },
  { id: 'finance-pl', num: 2, label: 'گزارش‌های مالی', domain: 'finance', chart: 'ledger', icon: <Wallet size={22} /> },
  { id: 'catalog', num: 3, label: 'تحلیل کاتالوگ و پیشنهادها', domain: 'inventory', chart: 'bar', icon: <Package size={22} /> },
  { id: 'rep-perf', num: 4, label: 'عملکرد فروشندگان', domain: 'team', chart: 'leaderboard', heatmap: true, icon: <Users size={22} /> },
  { id: 'proposals', num: 5, label: 'پیشنهادهای تجاری', domain: 'inventory', chart: 'list', icon: <FileText size={22} /> },
  { id: 'visit', num: 6, label: 'ویزیت و پخش', domain: 'team', chart: 'bar', heatmap: true, icon: <MapPin size={22} /> },
  { id: 'routes', num: 7, label: 'عملکرد مسیرها و توزیع', domain: 'distribution', chart: 'bar', heatmap: true, icon: <Truck size={22} /> },
  { id: 'returns', num: 8, label: 'مرجوعی و نشت فروش', domain: 'distribution', chart: 'ledger', icon: <RotateCcw size={22} /> },
  { id: 'team-activity', num: 9, label: 'فعالیت تیم فروش', domain: 'team', chart: 'list', heatmap: true, icon: <Activity size={22} /> },
  { id: 'delivery', num: 10, label: 'کیفیت تحویل', domain: 'distribution', chart: 'gauge', heatmap: true, icon: <ClipboardList size={22} /> },
  { id: 'discrepancy', num: 11, label: 'مغایرت‌ها و استثناها', domain: 'distribution', chart: 'list', icon: <Activity size={22} /> },
];

const DOMAINS: { id: DomainId; label: string; icon: React.ReactNode }[] = [
  { id: 'sales', label: 'فروش و درآمد', icon: <ShoppingCart size={18} /> },
  { id: 'distribution', label: 'مسیر و توزیع', icon: <Truck size={18} /> },
  { id: 'team', label: 'تیم فروش', icon: <Users size={18} /> },
  { id: 'inventory', label: 'کاتالوگ و موجودی', icon: <Package size={18} /> },
  { id: 'finance', label: 'مالی', icon: <Wallet size={18} /> },
  { id: 'receivables', label: 'مطالبات', icon: <Banknote size={18} /> },
];

const PERIOD_OPTIONS = [
  { value: '7d', label: '۷ روز اخیر', days: 7 },
  { value: '30d', label: '۳۰ روز اخیر', days: 30 },
  { value: '90d', label: '۹۰ روز اخیر', days: 90 },
  { value: '12m', label: '۱۲ ماهه', days: 365 },
  { value: 'all', label: 'کل سوابق', days: null },
];

export function ReportsHub({ state, canViewFinance, canViewPayments, canOpenJournalCoverage, canFollowUpJournalCoverage, canViewChurn, canCreateFollowUp, receivableAccounts }: ReportsHubProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const churn = params.get('churn');
  const audience = churn === 'owner' || churn === 'supervisor' || churn === 'manager' ? churn : undefined;
  const [domain, setDomain] = useTabParam(
    ['sales', 'distribution', 'team', 'inventory', 'finance', 'receivables'] as const,
    'sales',
    'tab',
    true
  );
  const [period, setPeriod] = useState('30d');
  const [activeReport, setActiveReport] = useState<string | null>(null);

  const domainMeta = DOMAINS.find((d) => d.id === domain) || DOMAINS[0];
  const domainReports = REPORT_DEFS.filter((r) => r.domain === domain);
  const isLedgerDomain = domain === 'finance' || domain === 'receivables';

  const now = useMemo(() => new Date(), []);
  const periodMeta = useMemo(() => PERIOD_OPTIONS.find((p) => p.value === period) || PERIOD_OPTIONS[1], [period]);

  const today = toLocalDateISO(now);
  const cutoffIso = useMemo(() => {
    if (periodMeta.days === null) return null;
    const from = new Date(now);
    from.setDate(from.getDate() - periodMeta.days + 1);
    return toLocalDateISO(from);
  }, [periodMeta, now]);

  const monthFormatter = useMemo(
    () => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    []
  );

  const metrics = useMemo(() => {
    const rawInvoices: ReportInvoice[] = (state.invoices || []).filter(inv => isReceivableInvoice(inv));
    const rawPayments = ((state.payments || []) as ReportPayment[]).filter(p => !p.deletedAt && !p.isDeleted);
    const rawQuotes = (state.quotes || []).filter(q => !q.deletedAt && !(q as Record<string, unknown>).isDeleted);
    const users = (state.users || []).filter(u => !u.deletedAt && !(u as Record<string, unknown>).isDeleted && (u.isActive ?? u.active) !== false);
    const rawTasks = (state.tasks || []).filter(t => !t.deletedAt && !(t as Record<string, unknown>).isDeleted);
    const rawActivities = (state.activities || []).filter(a => !a.deletedAt && !(a as Record<string, unknown>).isDeleted);

    const matchDate = (isoStr?: string) => {
      if (!isoStr) return false;
      const day = String(isoStr).slice(0, 10);
      return day <= today && (!cutoffIso || day >= cutoffIso);
    };

    const invoices = rawInvoices.filter(i => matchDate(i.date || i.createdAt));
    const payments = rawPayments.filter(p => matchDate(p.date || p.createdAt));
    const quotes = rawQuotes.filter(q => matchDate(q.createdAt));
    const tasks = rawTasks.filter(t => matchDate(String(t.createdAt || t.dueDate || '')));
    const activities = rawActivities.filter(a => matchDate(a.dateTime));

    const totalSales = invoices.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0);
    const totalPaid = payments.filter(p => p.status === 'CLEARED').reduce((sum, p) => { const amount=Number(p.amount); return sum + (p.amount != null && Number.isFinite(amount) && amount >= 0 ? amount : 0); }, 0);

    const fromMonth = cutoffIso ? cutoffIso.slice(0, 7) : '0000-00';
    const toMonth = now.toISOString().slice(0, 7);
    const target = (state.salesTargets || [])
      .filter(t => t.periodMonth >= fromMonth && t.periodMonth <= toMonth)
      .reduce((sum, t) => sum + Math.max(0, Number(t.revenueTargetRials) || 0), 0);
    // This view has invoice gross only: actual net sales requires finance reconciliation.
    const achievement: number | null = null;

    const monthKeys = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: '2-digit', timeZone: 'UTC' });
    const byMonth = new Map<string, { label: string; total: number }>();
    for (const invoice of [...invoices].sort((a,b) => String(a.date || a.createdAt).localeCompare(String(b.date || b.createdAt)))) {
      const day = new Date(String(invoice.date || invoice.createdAt).slice(0, 10) + 'T00:00:00Z');
      const amount = Number(invoice.totalAmount);
      if (!Number.isFinite(day.getTime()) || invoice.totalAmount == null || !Number.isFinite(amount)) continue;
      const key = monthKeys.format(day);
      const bucket = byMonth.get(key) ?? { label:monthFormatter.format(day),total:0 };
      bucket.total += amount;
      byMonth.set(key,bucket);
    }
    const buckets = [...byMonth.values()];

    const payByMethod = new Map<string, number>();
    // Reconcile the donut against the very same CLEARED subset used by totalPaid.
    // A pending or deposited cheque is not a settled receipt.
    payments.filter(p => p.status === 'CLEARED').forEach(p => {
      const amount = Number(p.amount);
      if (p.amount == null || !Number.isFinite(amount) || amount < 0) return;
      const m = p.method === 'TRANSFER' ? 'حواله بانکی' : p.method === 'CHEQUE' ? 'چک وصول‌شده' : p.method === 'CASH' ? 'نقدی' : (p.method || 'سایر');
      payByMethod.set(m, (payByMethod.get(m) || 0) + amount);
    });
    const paySegments = Array.from(payByMethod.entries()).map(([name, value]) => ({ name, value }));

    const byOwner = new Map<string, number>();
    invoices.forEach(inv => {
      const oid = String(inv.ownerId || inv.createdBy || 'UNASSIGNED');
      byOwner.set(oid, (byOwner.get(oid) || 0) + (Number(inv.totalAmount) || 0));
    });
    const leaderboard = Array.from(byOwner.entries())
      .map(([id, amount]) => {
        const u = users.find(x => x.id === id);
        return { id, name: u?.name || u?.username || (id === 'UNASSIGNED' ? 'بدون فروشنده' : id), amount };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    const heatX = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
    const topSellers = leaderboard.slice(0, 5);
    const heatY = topSellers.map(r => r.name);
    const heatCells: [number, number, number][] = [];
    if (topSellers.length > 0) {
      invoices.forEach(inv => {
        const d = inv.date || inv.createdAt;
        if (!d) return;
        const dt = new Date(d);
        if (Number.isNaN(dt.getTime())) return;
        const dayIdx = (dt.getDay() + 1) % 7;
        const oid = String(inv.ownerId || inv.createdBy || 'UNASSIGNED');
        const yi = topSellers.findIndex(t => t.id === oid);
        if (yi < 0) return;
        const amt = Number(inv.totalAmount) || 0;
        const existing = heatCells.find(c => c[0] === dayIdx && c[1] === yi);
        if (existing) existing[2] += amt;
        else heatCells.push([dayIdx, yi, amt]);
      });
    }

    return {
      totalSales,
      totalPaid,
      invoiceCount: invoices.length,
      quoteCount: quotes.length,
      userCount: users.length,
      taskCount: tasks.length,
      activityCount: activities.length,
      target,
      achievement,
      monthlyLabels: buckets.map(b => b.label),
      monthlyValues: buckets.map(b => b.total),
      paySegments,
      leaderboard,
      hasInvoiceData: invoices.length > 0,
      hasPaymentData: payments.some(p => p.status === 'CLEARED' && p.amount != null && Number.isFinite(Number(p.amount)) && Number(p.amount) >= 0),
      heatX,
      heatY,
      heatCells,
    };
  }, [state, cutoffIso, now, monthFormatter, today]);

  const periodLabel = periodMeta.label;
  const activeDef = domainReports.find((r) => r.id === activeReport);
  const returnReport = activeDef?.id === 'returns';
  // Domain-specific reports must not reuse generic invoice charts as purported evidence.
  const specializedDestinations: Record<string, {path: string; description: string}> = {
    'sales-perf': {path:'/reports?view=analytical&report=2',description:'تحقق هدف و فروش خالص فقط پس از تطبیق دفتر قطعی با فاکتورها و مرجوعی'},
    'rep-perf': {path:'/reports?view=analytical&report=2',description:'عملکرد فروشندگان باید از حقایق فروش خالص منطبق با دفتر و با انتساب معتبر خوانده شود'},
    routes: {path:'/geo-intelligence',description:'تحلیل مسیر و فروش منتسب به تور و مشتری'},
    visit: {path:'/reports?view=analytical&report=6',description:'شواهد ویزیت و علت ثبت‌نشدن سفارش'},
    delivery: {path:'/reports?view=analytical&report=10',description:'رویدادهای تحویل؛ درصد تحقق فروش شاخص کیفیت تحویل نیست'},
    discrepancy: {path:'/audit',description:'یافته‌های مغایرت همراه با شواهد و گردش رسیدگی'},
    catalog: {path:'/reports?view=analytical&report=3',description:'کالاها و اطلاعات عملیاتی؛ نمودار فروش عمومی تحلیل موجودی نیست'},
    proposals: {path:'/quotes',description:'مذاکرات و سفارش‌های پیشنهادی معتبر'},
    'team-activity': {path:'/activities',description:'فعالیت‌ها و پیگیری‌های واقعی تیم'},
  };
  const specializedDestination = activeDef ? specializedDestinations[activeDef.id] : undefined;
  const officialReturnReport = returnReport && canOpenJournalCoverage && getActiveDataProvider().name === 'SQLSERVER_BACKEND';

  const exportCurrentReport = () => {
    const content = csvRows([
      ['عنوان', 'مقدار'],
      ['حوزه گزارش', domainMeta.label],
      ['بازه زمانی', periodLabel],
      ['جمع ناخالص فاکتورهای دوره (ریال؛ نه فروش خالص)', metrics.hasInvoiceData ? metrics.totalSales : null],
      ['مجموع دریافت‌های تسویه‌شده (ریال)', metrics.hasPaymentData ? metrics.totalPaid : null],
      ['تعداد فاکتورها', metrics.invoiceCount],
      ['تعداد پیش‌فاکتورها', metrics.quoteCount],
      ...(activeDef ? [['گزارش فعال', activeDef.label]] : []),
      ...(metrics.leaderboard.length > 0
        ? [['نام فروشنده', 'مبلغ ناخالص فاکتورهای منتسب (ریال)'], ...metrics.leaderboard.map(row => [row.name, row.amount])] : []),
    ]);
    downloadCsv(content, `report_${domain}_${period}_${toLocalDateISO()}`);
  };

  return (
    <div className="flex flex-col gap-3.5 pb-24 px-2 pt-2 max-w-5xl mx-auto w-full" dir="rtl">
      {!isLedgerDomain && <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            density="compact"
            className="w-auto rounded-full"
            aria-label="بازه زمانی"
          >
            {PERIOD_OPTIONS.filter(o => !returnReport || o.days !== null).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
        </div>
        {!returnReport && <ExportMenuButton onExportCsv={exportCurrentReport} />}
      </div>}

      <div id="reports-domain-selector" data-tour-actions className="flex flex-wrap gap-1.5">
        {DOMAINS.filter(item => canViewFinance || (item.id !== 'finance' && item.id !== 'receivables')).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => { setDomain(d.id); setActiveReport(null); }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer',
              domain === d.id
                ? 'bg-primary text-on-primary border-primary shadow-xs'
                : 'bg-surface text-text-secondary border-border hover:bg-sunken hover:text-text-main'
            )}
          >
            {d.icon}
            {d.label}
          </button>
        ))}
      </div>

      {domain === 'sales' && (audience || !activeReport) && canViewChurn && getActiveDataProvider().name === 'SQLSERVER_BACKEND' &&
        <PurchaseCycleFollowUp key={JSON.stringify([state.currentUserId,audience])} viewer={state.currentUserId ?? ''}
          accounts={state.accounts ?? []} canCreate={canCreateFollowUp} audience={audience} />}

      {domain === 'receivables' && (
        canViewFinance
          ? <LedgerReceivablesReport state={state} accounts={receivableAccounts} canViewPayments={canViewPayments} />
          : <p role="status" className="text-xs text-text-secondary">مجوز مشاهدهٔ گزارش مطالبات وجود ندارد.</p>
      )}
      {domain === 'finance' && (
        canViewFinance ? (
          <section className="space-y-3" aria-label="گزارش‌های مالی">
            <SectionHeader title={domainReports[0]?.label || 'گزارش‌های مالی'} />
            <ProfitLossWidget state={state} />
            <CashFlowPanel />
          </section>
        ) : <p role="status" className="text-xs text-text-secondary">مجوز مشاهدهٔ گزارش‌های مالی وجود ندارد.</p>
      )}

      {!isLedgerDomain && !activeReport && (
        <>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-3"><SectionHeader title={`گزارشات ${domainMeta.label}`} action={domainMeta.icon} /></div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {domainReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => { if (r.id === 'returns' && !cutoffIso) setPeriod('30d'); setActiveReport(r.id); }}
                  className="relative flex flex-col items-center gap-2 p-3 rounded-2xl border border-border/80 bg-canvas/70 hover:bg-surface hover:border-primary/40 transition-colors cursor-pointer"
                >
                  {r.heatmap && (
                    <span
                      className="absolute top-1.5 left-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary"
                      title="قابل نمایش روی نقشه حرارتی"
                      aria-label="نقشه حرارتی"
                    >
                      <Flame size={12} strokeWidth={2.2} />
                    </span>
                  )}
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    {r.icon}
                  </span>
                  <span className="text-caption font-semibold text-text-main text-center leading-tight">{r.label}</span>
                </button>
              ))}
              {domainReports.length === 0 && (
                <p className="col-span-full text-xs text-text-muted text-center py-6">
                  گزارشی در این حوزه تعریف نشده است.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <KpiCard
              label="جمع ناخالص فاکتورهای بازه"
              value={metrics.hasInvoiceData ? formatMoneyCompact(metrics.totalSales) : '—'}
              density="compact"
              sparkline={metrics.monthlyValues}
              unit="ریال"
              empty={!metrics.hasInvoiceData}
              onClick={() => setActiveReport(domainReports[0]?.id || null)}
            />
            <KpiCard
              label="تعداد فاکتورهای معتبر"
              value={formatCount(metrics.invoiceCount)}
              density="compact"
              unit="فقره"
              empty={!metrics.hasInvoiceData}
              onClick={() => setActiveReport(domainReports[0]?.id || null)}
            />
          </div>
        </>
      )}

      {!isLedgerDomain && activeReport && activeDef && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setActiveReport(null)}
            className="self-start text-xs text-primary font-bold inline-flex items-center gap-1 cursor-pointer hover:underline"
          >
            <ArrowRight size={15} />
            بازگشت به فهرست گزارشات
          </button>

          {returnReport ? (
            officialReturnReport && cutoffIso ? <JournalCoveragePanel key={state.currentUserId}
              period={{from:cutoffIso,to:today,dimension:'category'}} focusReturns canFollowUp={canFollowUpJournalCoverage} />
              : <p role="status" className="text-xs text-text-secondary">گزارش مرجوعی به دسترسی سازمانی مالی و اسناد پایگاه دادهٔ مرکزی نیاز دارد.</p>
          ) : specializedDestination ? (
            <section className="rounded-2xl border border-border bg-surface p-4 space-y-3" role="status">
              <h3 className="text-sm font-bold text-text-main">{activeDef.label}</h3>
              <p className="text-xs text-text-secondary">{specializedDestination.description}</p>
              <p className="text-xs text-text-secondary">به‌جای نمودار عمومی و بدون شواهد این شاخص، گزارش مرتبط و قابل پیگیری را باز کنید.</p>
              <button type="button" onClick={() => navigate(specializedDestination.path)}
                className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-xs font-bold text-on-primary">
                مشاهده داده و جزئیات مرتبط
              </button>
            </section>
          ) : <>
          <div className="grid grid-cols-2 gap-2.5">
            <KpiCard
              label="مبلغ ناخالص فاکتورهای بازه"
              value={metrics.hasInvoiceData ? formatMoneyCompact(metrics.totalSales) : '—'}
              density="compact"
              sparkline={metrics.monthlyValues}
              unit="ریال"
              empty={!metrics.hasInvoiceData}
            />
            <KpiCard
              label="تحقق هدف"
              value={metrics.achievement !== null ? formatPercent(metrics.achievement, 0) : 'نامشخص'}
              density="compact"
              empty={metrics.achievement === null}
              emptyMessage="فروش خالص دوره با دفتر مالی تطبیق نشده است"
            />
          </div>

          {activeDef.chart === 'line' && (
            <NeoLineChart
              title={activeDef.label}
              periodLabel={periodLabel}
              labels={metrics.monthlyLabels}
              values={metrics.monthlyValues}
              seriesName="ناخالص فاکتورها"
              empty={!metrics.hasInvoiceData}
            />
          )}

          {(activeDef.chart === 'gauge' || activeDef.id === 'sales-perf' || activeDef.id === 'delivery') && (
            <NeoGaugeChart
              title={activeDef.label}
              periodLabel={periodLabel}
              value={metrics.achievement === null ? 0 : Math.round(metrics.achievement)}
              max={100}
              gaugeTitle="تحقق هدف — نیازمند تطبیق دفتر"
              empty={metrics.achievement === null}
            />
          )}

          {activeDef.chart === 'donut' && (
            <NeoDonutChart
              title="ترکیب دریافت‌ها"
              periodLabel={periodLabel}
              segments={
                metrics.paySegments.length
                  ? metrics.paySegments
                  : [{ name: 'بدون داده', value: 0 }]
              }
              centerLabel={metrics.hasPaymentData ? formatMoneyCompact(metrics.totalPaid) : undefined}
              empty={!metrics.hasPaymentData}
            />
          )}

          {(activeDef.chart === 'bar' || activeDef.id === 'routes' || activeDef.id === 'catalog' || activeDef.id === 'visit') && (
            <ChartCard title={activeDef.label} periodLabel={periodLabel} empty={!metrics.hasInvoiceData}>
              <BarChart
                data={metrics.monthlyLabels.map((label, i) => ({
                  label,
                  value: metrics.monthlyValues[i] || 0,
                }))}
                highlight={metrics.monthlyValues.reduce((bi, v, i, arr) => (v > arr[bi] ? i : bi), 0)}
                height={180}
              />
            </ChartCard>
          )}

          {(activeDef.chart === 'leaderboard' || activeDef.id === 'rep-perf') && (
            <ChartCard
              title="رتبه‌بندی مبلغ ناخالص فاکتورهای منتسب"
              periodLabel={periodLabel}
              empty={metrics.leaderboard.length === 0}
              emptyMessage="برای این بازه دادهٔ فروشنده‌ای ثبت نشده"
            >
              <ul className="space-y-2">
                {metrics.leaderboard.map((row, idx) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-canvas px-3 py-2"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                        {formatCount(idx + 1)}
                      </span>
                      <span className="text-xs font-semibold text-text-main truncate">{row.name}</span>
                    </span>
                    <span className="text-xs font-bold tabular-nums text-text-main shrink-0">
                      {formatMoneyCompact(row.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </ChartCard>
          )}

          {activeDef.heatmap && (
            <NeoHeatmapChart
              title={`نقشه حرارتی مبلغ ناخالص فاکتورها · ${activeDef.label}`}
              periodLabel={periodLabel}
              xLabels={metrics.heatX}
              yLabels={metrics.heatY.length ? metrics.heatY : ['—']}
              cells={metrics.heatCells}
              seriesName="ناخالص فاکتورها"
              empty={!metrics.hasInvoiceData || metrics.heatCells.length === 0}
            />
          )}

          {(activeDef.chart === 'list' || activeDef.id === 'discrepancy' || activeDef.id === 'proposals' || activeDef.id === 'team-activity') && (
            <ChartCard title={activeDef.label} periodLabel={periodLabel}>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-caption text-text-muted">فاکتورها</div>
                  <div className="text-base font-bold tabular-nums">{formatCount(metrics.invoiceCount)}</div>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-caption text-text-muted">پیشنهادها</div>
                  <div className="text-base font-bold tabular-nums">{formatCount(metrics.quoteCount)}</div>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-caption text-text-muted">فعالیت‌ها</div>
                  <div className="text-base font-bold tabular-nums">{formatCount(metrics.activityCount)}</div>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-caption text-text-muted">وظایف</div>
                  <div className="text-base font-bold tabular-nums">{formatCount(metrics.taskCount)}</div>
                </div>
              </div>
            </ChartCard>
          )}
          </>}
        </div>
      )}
    </div>
  );
}

function LedgerReceivablesReport({ state, accounts, canViewPayments }: {
  state: AppState;
  accounts: Account[];
  canViewPayments: boolean;
}) {
  const navigate = useNavigate();
  const { serverVersion } = useDataSyncStatus();
  const {scope} = useLedgerBookScope();
  const ledger = useDataQuery(provider => provider.getDetailSubsidiaryBalances({ ...scope,byPeriod:true,role:'RECEIVABLE' }), [state.currentUserId,serverVersion,scope?.source,scope?.currency]);
  const creditNotes = useDataQuery(provider => provider.getCreditNoteEvidence(), [state.currentUserId, serverVersion]);
  const allocations = useDataQuery(
    provider => canViewPayments ? provider.getPaymentAllocations() : Promise.resolve(null),
    [canViewPayments, state.currentUserId, serverVersion]
  );
  const result = ledger.data;
  const authorizedIds = new Set(accounts.map(account => account.id));
  const invoices = (state.invoices || [])
    .map(row => ({ ...row, customerId: row.accountId || row.customerId }))
    .filter(row => authorizedIds.has(row.customerId));
  const payments = canViewPayments ? (state.payments || [])
    .map(row => ({ ...row, customerId: row.accountId || row.customerId }))
    .filter(row => authorizedIds.has(row.customerId)) : [];
  const invoiceIds = new Set(invoices.map(row => row.id));
  const paymentIds = new Set(payments.map(row => row.id));
  const allocationReview = canViewPayments && !allocations.loading && !allocations.error && allocations.data
    ? reconcileReceivables(invoices, payments, allocations.data.filter(row =>
        invoiceIds.has(row.invoiceId) && paymentIds.has(row.paymentId)))
    : null;
  const completeAccounts = accounts.filter(account => {
    const view = resolveCustomerBalanceView(result, account);
    return view.kind === 'OK' && !view.incomplete;
  });

  return (
    <section className="space-y-3" aria-label="گزارش مطالبات دفتری">
      <SectionHeader title="مطالبات دفتری" />
      <LedgerBookSourceSelect viewer={state.currentUserId} />
      {result?.asOf && <p className="text-caption text-text-secondary">ماندهٔ گواهی‌شده تا {formatAppDate(result.asOf)}</p>}
      {ledger.loading && <p role="status" className="text-xs text-text-secondary">در حال دریافت ماندهٔ دفتری…</p>}
      {!ledger.loading && (ledger.error || result?.status === 'UNAVAILABLE') && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-danger">
          <span>ماندهٔ دفتری در دسترس نیست. {ledger.error?.message || result?.reason}</span>
          <Button type="button" variant="ghost" onClick={() => void ledger.refetch()}>تلاش مجدد</Button>
        </div>
      )}
      {!ledger.loading && !ledger.error && result?.status !== 'UNAVAILABLE' && (
        completeAccounts.length ? (
          <>
            <p className="text-xs text-text-secondary">
              {isDemoContext(state) ? 'منبع آزمایشی' : result?.source === 'SQLSERVER_BACKEND' ? 'منبع دفتر کل سرور' : 'منبع دفتر کل محلی'}
              {' · '}برآورد بر اساس کل سوابق قابل مشاهده
            </p>
            {completeAccounts.length < accounts.length && (
              <p role="status" className="text-xs text-text-secondary">برخی مشتریان ماندهٔ قابل‌محاسبه ندارند و در برآورد لحاظ نشده‌اند.</p>
            )}
            <ReceivablesLifoPanel
              ledgerBalances={result}
              accounts={completeAccounts}
              invoices={invoices}
              allowedDays={state.settings?.orgConfig?.allowedCreditDays}
              agingBounds={state.settings?.agingBucketBounds}
              sellerName={key => state.users.find(user => user.id === key)?.name || ''}
                  sellerAvatar={key => (state.users || []).find(u => u.id === key)?.avatar}
              onOpenCustomer={id => navigate(`/accounts/${encodeURIComponent(id)}`)}
            />
          </>
        ) : <p role="status" className="text-xs text-text-secondary">ماندهٔ دفتری قابل‌محاسبه‌ای برای مشتریان قابل مشاهده وجود ندارد.</p>
      )}
      {!ledger.loading && !ledger.error && result && result.status !== 'UNAVAILABLE' && (
        <CreditorBalanceReview accounts={accounts} ledger={result} locale={state.settings?.locale} />
      )}
      {canViewPayments && (
        <div className="rounded-xl border border-border bg-surface p-3 text-xs text-text-secondary">
          <h3 className="mb-1 font-bold text-text-main">بررسی تخصیص دریافت‌ها</h3>
          {allocations.error ? (
            <div role="alert" className="flex flex-wrap items-center gap-2">
              <span>دریافت تخصیص‌ها ناموفق بود. {allocations.error.message}</span>
              <Button type="button" variant="ghost" onClick={() => void allocations.refetch()}>تلاش مجدد</Button>
            </div>
          ) : allocations.loading ? <p role="status">در حال دریافت تخصیص‌ها…</p> : (
            <p>{allocationReview && allocationReview.issues.length
              ? `${formatCount(allocationReview.issues.length)} مورد نیازمند بررسی`
              : 'نتیجهٔ تطبیق قطعی در دسترس نیست.'}</p>
          )}
          <p className="mt-1">تخصیص‌های سامانهٔ ارتباط با مشتری فقط برای بررسی به کار می‌روند. برآورد مطالبات از دفتر کل محاسبه می‌شود.</p>
        </div>
      )}
      <section className="rounded-xl border border-border bg-surface p-3 text-xs text-text-secondary" aria-label="شواهد اعلامیهٔ بستانکاری">
        <h3 className="mb-2 font-bold text-text-main">شواهد اعلامیهٔ بستانکاری</h3>
        {creditNotes.loading ? <p role="status">در حال دریافت اعلامیه‌ها…</p>
          : creditNotes.error || !creditNotes.data || creditNotes.data.status === 'UNAVAILABLE' ? (
            <div role="alert" className="flex flex-wrap items-center gap-2">
              <span>منبع اعلامیهٔ بستانکاری در دسترس نیست.</span>
              <Button type="button" variant="ghost" onClick={() => void creditNotes.refetch()}>بازخوانی اعلامیه‌ها</Button>
            </div>
          ) : creditNotes.data.status === 'RESTRICTED' ? <p role="status">مجوز مشاهدهٔ اعلامیه‌ها را ندارید.</p>
            : creditNotes.data.status === 'EMPTY' ? <p role="status">اعلامیهٔ ثبت‌شده‌ای در محدودهٔ دسترسی شما یافت نشد.</p>
              : (
                <>
                  <ul className="divide-y divide-border">
                    {creditNotes.data.items.map(note => (
                      <li key={note.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                        <div className="min-w-0 break-all">
                          <bdi className="font-bold text-text-main">{note.externalId}</bdi>
                          {' · '}<bdi>{note.sourceSystemCode}</bdi>
                          {' · '}{formatAppDate(note.issuedOn, state.settings?.locale)}
                        </div>
                        <span className={note.evidence === 'LINKED' ? 'text-text-secondary' : 'text-warning'}>
                          {CREDIT_NOTE_EVIDENCE_LABELS[note.evidence] ?? 'رابطه نامشخص'}
                          {note.invoiceNumber && <> · <bdi>{note.invoiceNumber}</bdi></>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {creditNotes.data.hasMore && <p className="mt-2">آخرین {formatCount(creditNotes.data.items.length)} اعلامیه نمایش داده شده است.</p>}
                </>
              )}
      </section>
    </section>
  );
}

const CREDIT_NOTE_EVIDENCE_LABELS: Record<CreditNoteEvidenceRow['evidence'], string> = {
  LINKED: 'فاکتور مرتبط',
  INVOICE_MISSING: 'فاکتور مرتبط یافت نشد',
  ACCOUNT_MISSING: 'طرف‌حساب نامشخص',
  ACCOUNT_MISMATCH: 'مغایرت طرف‌حساب',
  SOURCE_MISMATCH: 'مغایرت سامانهٔ مبدأ',
  INVOICE_VOID: 'فاکتور باطل‌شده',
};

export default ReportsHub;
