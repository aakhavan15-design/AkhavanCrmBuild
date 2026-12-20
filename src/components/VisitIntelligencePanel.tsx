import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from './ui/Card';
import { InputControl } from './ui/Input';
import {SearchableSelect} from './ui/SearchableSelect';
import {formatCount} from '../lib/format';
import { buildVisitIntelligence, visitReasonLabel } from '../lib/visitIntelligence';
import type { VisitIntelCustomer, VisitIntelInvoice, VisitIntelReceivable, VisitIntelReturn, VisitIntelTour, VisitIntelVisit, VisitIntelLabel } from '../lib/visitIntelligence';

interface Props {
  customers: VisitIntelCustomer[];
  visits: VisitIntelVisit[];
  invoices: VisitIntelInvoice[];
  returns: VisitIntelReturn[];
  tours: VisitIntelTour[];
  receivables: VisitIntelReceivable[];
  financeVisible: boolean;
  asOf: string;
  /** Source completeness is unknown until the integration is verified. */
  historyComplete?: boolean;
  invoiceHistoryComplete?: boolean;
}
const fmt=(n:number)=>formatCount(n);
const currency=(n:number|null)=>n===null?'نامشخص':fmt(n)+' ریال';
const fdate=(date:string|null)=>date?new Date(date+'T00:00:00Z').toLocaleDateString('fa-IR'):'ثبت نشده';
type Filter='all'|'unvisited'|'tour'|'tour-collection'|'missed'|'collection'|'valuable'|'purchase-due'|'no-order';
const filterNames:Record<Filter,string>={all:'همه',unvisited:'فاقد ویزیت ثبت‌شده',tour:'تور این هفته','tour-collection':'وصول در تور این هفته',missed:'تور بدون مراجعه ثبت‌شده',collection:'وصول معوق',valuable:'ارزشمند / عمده', 'purchase-due':'موعد خرید مجدد', 'no-order':'بدون سفارش'};
export function VisitIntelligencePanel(props: Props) {
  const [filter,setFilter]=useState<Filter>('all');
  const [search,setSearch]=useState('');
  const [days,setDays]=useState(14);
  const [expanded,setExpanded]=useState<string|null>(null);
  const report=useMemo(()=>buildVisitIntelligence({
    customers:props.customers,visits:props.visits,invoices:props.financeVisible?props.invoices:[],
    returns:props.financeVisible?props.returns:[],tours:props.tours,
    receivables:props.financeVisible?props.receivables:[],
    asOf:props.asOf,historyComplete:props.historyComplete,
    invoiceHistoryComplete:props.invoiceHistoryComplete,visitTargetDays:days,
  }),[props.customers,props.visits,props.invoices,props.returns,props.tours,props.receivables,props.financeVisible,props.asOf,props.historyComplete,props.invoiceHistoryComplete,days]);
  const filtered=report.customerRows.filter(row=>{
    if(search && !(row.name+' '+row.customerId).toLocaleLowerCase('fa').includes(search.trim().toLocaleLowerCase('fa')))return false;
    if(filter==='unvisited')return row.recordedVisits===0;
    if(filter==='tour')return row.tourStops.length>0;
    if(filter==='tour-collection')return row.tourStops.length>0&&!!row.receivable&&row.receivable.overdueAmount>0;
    if(filter==='missed')return row.unconfirmedTourStops>0;
    if(filter==='collection')return !!row.receivable&&row.receivable.overdueAmount>0;
    if(filter==='valuable')return row.reasons.includes('HIGH_VALUE')||row.reasons.includes('WHOLESALE');
    if(filter==='purchase-due')return row.purchaseDue;
    if(filter==='no-order')return row.reasons.includes('NO_ORDER');
    return true;
  });
  const exportPrioritiesCsv=()=>{
    const csvCell=(value: unknown)=>{
      const original=String(value??'');
      const safe=/^[=+@\-\t\r]/.test(original.trimStart()) ? "'"+original : original;
      return '"'+safe.replace(/"/g,'""')+'"';
    };
    const records=[
      ['رتبه','شناسه مشتری','نام مشتری','امتیاز','دلایل اولویت','ویزیت ثبت‌شده','آخرین ویزیت','آخرین نتیجه','آخرین فاکتور','فروش ثبت‌شده (ریال)','مانده معوق معتبر (ریال)','تور رسمی این هفته'],
      ...filtered.map((row,index)=>[
        index+1,row.customerId,row.name,row.score,row.reasons.filter(r=>r!=='OUTSIDE_WEEK_TOUR').map(r=>visitReasonLabel[r]).join('؛ '),
        row.recordedVisits,row.lastVisitDate||'',row.lastVisitOutcome||'',
        props.financeVisible?(row.lastInvoiceDate||''):'',
        props.financeVisible?(row.salesTotal??''):'',
        props.financeVisible?(row.receivable?.overdueAmount??''):'',
        row.tourStops.map(stop=>stop.date+' / '+stop.routeId+' / '+stop.sequence).join('؛ '),
      ]),
    ];
    const csv='\uFEFF'+records.map(record=>record.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url;a.download='akhavan-visit-priorities-'+report.weekStart+'.csv';
    document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1500);
  };
  return <Card padding="lg" className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="text-base font-black text-text-main">هوش و اولویت‌بندی ویزیت مشتریان</h2>
      <p className="mt-1 text-xs leading-6 text-text-secondary">ترکیب مراجعه واقعیِ ثبت‌شده، تور رسمی سامانه مالی و سابقه فروش در محدوده دسترسی شما؛ امتیاز یک اولویت پیشنهادی توضیح‌پذیر است، نه رتبه رسمی یا پیش‌بینی قطعی.</p></div>
      <button type="button" onClick={exportPrioritiesCsv} className="min-h-10 rounded-xl border border-border px-3 py-2 text-xs font-bold text-primary">خروجی اکسلِ اولویت‌ها</button>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[['مشتری قابل بررسی',report.customerCount],['فاقد ویزیت ثبت‌شده',report.withoutRecordedVisits],['در تور سامانه مالی این هفته',report.inErpTour],['ویزیت واقعی ثبت‌شده',report.totalActualVisits]].map(([title,value])=>
        <div key={String(title)} className="rounded-xl border border-border bg-canvas p-3"><div className="text-xs text-text-secondary">{title}</div><div className="mt-1 text-xl font-black text-text-main">{fmt(Number(value))}</div></div>)}
    </div>
    {report.incompleteSources.length>0&&<div role="status" className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs leading-6 text-text-main">
      <strong>محدودیت داده:</strong> {report.incompleteSources.join('؛ ')}. نبود سابقه در این گزارش، اثبات «هرگز مراجعه نشده» نیست.
    </div>}
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_130px]">
      <label className="text-xs font-bold text-text-secondary">جست‌وجوی مشتری<InputControl className="mt-1" value={search} onChange={e=>setSearch(e.target.value)} placeholder="نام یا شناسه"/></label>
      <label className="text-xs font-bold text-text-secondary">فیلتر
        <SearchableSelect value={filter} onChange={value=>setFilter(value as Filter)}
        options={Object.entries(filterNames).map(([value,label])=>({value,label}))} placeholder="انتخاب فیلتر"/>
      </label>
      <label className="text-xs font-bold text-text-secondary">آستانه عدم مراجعه (روز)<InputControl className="mt-1" type="number" min={1} max={365} value={days} onChange={e=>setDays(Math.max(1,Math.min(365,Number(e.target.value)||14)))}/></label>
    </div>
    {report.routes.length>0&&<div className="rounded-xl border border-border bg-canvas p-3">
      <h3 className="text-xs font-black text-text-main">عملکرد ثبت‌شده تورهای رسمی این هفته</h3>
      <p className="mt-1 text-micro text-text-secondary">مقایسه برنامه سامانه مالی با مراجعه‌های ثبت‌شده در همان تاریخ و برای شناسه ویزیتور منطبق؛ سفارش اعلام‌شده در ویزیت هنوز فاکتور قطعی سامانه مالی محسوب نمی‌شود؛ مبلغ فقط از فاکتورهای دارای شناسه پیوند صریح در داده مجاز فعلی محاسبه می‌شود. نبود رویداد، اثبات عدم انجام مراجعه نیست.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-(--size-520) text-right text-xs">
          <thead className="text-text-secondary"><tr><th className="p-2">مسیر / ویزیتور</th><th className="p-2">ایستگاه برنامه‌ریزی‌شده</th><th className="p-2">مراجعه ثبت‌شده</th><th className="p-2">سفارش اعلام‌شده در ویزیت</th><th className="p-2">فاکتور مرتبط با شناسه سند</th><th className="p-2">مبلغ فاکتورهای مرتبط</th><th className="p-2">ایستگاه گذشته بدون ثبت</th><th className="p-2">دارای مانده معوق معتبر</th></tr></thead>
          <tbody>{report.routes.map(route=><tr key={route.routeId+route.repId} className="border-t border-border">
            <td className="p-2">{route.routeId} / {route.repId}</td>
            <td className="p-2">{fmt(route.plannedStops)}</td><td className="p-2">{fmt(route.recordedVisitsOnTourDate)}</td><td className="p-2">{fmt(route.recordedOrderOutcomes)}</td><td className="p-2">{props.financeVisible?fmt(route.linkedInvoiceCount):'محدود'}</td><td className="p-2">{props.financeVisible?currency(route.linkedInvoiceValue):'محدود'}</td>
            <td className="p-2">{fmt(route.unconfirmedPastStops)}</td><td className="p-2">{props.financeVisible?fmt(route.collectionDueStops):'محدود'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>}
    {report.reasonCounts.length>0 && <div className="rounded-xl border border-border bg-canvas p-3">
      <h3 className="text-xs font-black text-text-main">علت‌های ثبت‌شده برای ویزیت‌های بدون سفارش</h3>
      <div className="mt-2 flex flex-wrap gap-2">{report.reasonCounts.slice(0,8).map(item=><span key={item.reason} className="rounded-lg border border-border px-2 py-1 text-xs text-text-secondary">{item.reason}: {fmt(item.count)}</span>)}</div>
      <p className="mt-2 text-micro text-text-secondary">برچسب‌ها مطابق نتیجه ثبت‌شده‌اند؛ برای تشخیص قطعی عدم سفارش باید ارتباط ویزیت با سفارش سامانه مالی معتبر باشد.</p>
    </div>}
    <div className="space-y-2">
      {filtered.length===0?<p className="rounded-xl border border-dashed border-border p-4 text-xs text-text-secondary">مشتری سازگار با این فیلتر یا رکورد قابل مشاهده وجود ندارد.</p>:filtered.slice(0,100).map((row,index)=>
        <div key={row.customerId} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-black text-primary">{fmt(index+1)}.</span><strong className="text-sm text-text-main">{row.name}</strong><span className="text-xs text-text-secondary">اولویت {fmt(row.score)}</span></div>
              <div className="mt-1 flex flex-wrap gap-1">{row.reasons.filter(r=>r!=='OUTSIDE_WEEK_TOUR').map(reason=><span key={reason} className="rounded-md bg-canvas px-2 py-1 text-micro text-text-secondary">{visitReasonLabel[reason as VisitIntelLabel]}</span>)}</div>
            </div>
            <div className="flex items-center gap-2">
              <Link className="rounded-lg border border-border px-2 py-1.5 text-xs font-bold text-primary" to={'/accounts/'+encodeURIComponent(row.customerId)}>پرونده مشتری</Link>
              <button type="button" className="rounded-lg border border-border px-2 py-1.5 text-xs" aria-expanded={expanded===row.customerId} onClick={()=>setExpanded(expanded===row.customerId?null:row.customerId)}>{expanded===row.customerId?'بستن':'جزئیات'}</button>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-text-secondary sm:grid-cols-4">
            <span>ویزیت ثبت‌شده: <strong className="text-text-main">{fmt(row.recordedVisits)}</strong></span>
            <span>آخرین ویزیت: <strong className="text-text-main">{fdate(row.lastVisitDate)}</strong></span>
            <span>فاکتور ثبت‌شده: <strong className="text-text-main">{props.financeVisible?fmt(row.invoiceCount):'محدود'}</strong></span>
            <span>تور این هفته: <strong className="text-text-main">{row.tourStops.length?row.tourStops.map(s=>formatCount(s.sequence)).join('، '):'ثبت نشده'}</strong></span>
          </div>
          {expanded===row.customerId&&<div className="mt-3 space-y-2 border-t border-border pt-3 text-xs leading-6 text-text-main">
            <p><strong>آخرین نتیجه مراجعه:</strong> {row.lastVisitOutcome||'نامشخص'} {row.lastNoOrderReason?' — '+row.lastNoOrderReason:''}</p>
            <p><strong>رابطه ثبت‌شده ویزیت و خرید:</strong> {row.visitLinkedInvoice ? 'فاکتور '+(row.visitLinkedInvoice.invoiceNumber||row.visitLinkedInvoice.id) : 'شناسه سند مرتبط در ویزیت ثبت نشده؛ آخرین فاکتور زیر لزوماً نتیجه آخرین ویزیت نیست.'}</p>
            <p><strong>ریتم خرید:</strong> {props.financeVisible&&row.purchaseCycleDays!==null ? 'هر '+fmt(row.purchaseCycleDays)+' روز (میانه فاصله خرید)' : 'سابقه کافی یا مجوز مالی موجود نیست'}{props.financeVisible&&row.daysSincePurchase!==null?' · '+fmt(row.daysSincePurchase)+' روز از آخرین فاکتور':''}</p>
            <p><strong>سابقه خرید موجود:</strong> {props.financeVisible?currency(row.salesTotal):'مجوز مشاهده مالی وجود ندارد'} {props.financeVisible&&row.averageInvoice!==null?' · میانگین هر فاکتور '+currency(row.averageInvoice):''}</p>
            {props.financeVisible&&row.lastInvoice&&<div className="rounded-lg bg-canvas p-2">
              <p><strong>آخرین فاکتور موجود مشتری (نه لزوماً مربوط به آخرین ویزیت):</strong> {row.lastInvoice.invoiceNumber||row.lastInvoice.id} · {fdate(row.lastInvoiceDate)} · {currency(typeof row.lastInvoice.totalAmount==='number'?row.lastInvoice.totalAmount:null)}</p>
              {row.lastInvoice.items?.length ? <div className="mt-1 space-y-1">{row.lastInvoice.items.slice(0,15).map((item,i)=><p key={i}>{item.description||'کالای بدون نام'} · {fmt(Number(item.quantity)||0)} عدد · فی {currency(typeof item.unitPrice==='number'?item.unitPrice:null)}</p>)}</div>:<p className="text-text-secondary">ریز کالا و قیمت آخرین فاکتور در منبع حاضر موجود نیست.</p>}
            </div>}
            {props.financeVisible&&<p><strong>برگشت‌های مرتبط:</strong> {fmt(row.returnCount)} مورد · <strong>مانده معوق:</strong> {row.receivable?currency(row.receivable.overdueAmount):'تأییدشده در دسترس نیست'}</p>}
            {row.tourStops.map(s=><p key={s.tourId+':'+s.sequence}><strong>تور رسمی سامانه مالی:</strong> {fdate(s.date)} · مسیر {s.routeId} · ویزیتور {s.repId} · ایستگاه {fmt(s.sequence)}</p>)}
            <p className="text-text-secondary"><strong>مستندات:</strong> {row.evidence.length?row.evidence.join(' | '):'رکورد مستند موجود نیست'}</p>
            {row.warnings.length>0&&<p className="text-warning">{row.warnings.join('؛ ')}</p>}
          </div>}
        </div>)}
      {filtered.length>100&&<p className="text-xs text-text-secondary">۱۰۰ مشتری نخست نمایش داده شده‌اند؛ برای محدودکردن نتایج از فیلتر استفاده کنید.</p>}
    </div>
    <p className="text-micro leading-5 text-text-secondary">شروع هفته شنبه است. فقط مراجعه واقعی در آمار ویزیت شمرده می‌شود؛ برنامه سامانه مالی جایگزین مراجعه واقعی نیست. پرداخت قطعی، برگشت، سود و مانده باید از منابع مالی مجاز تأیید شوند.</p>
  </Card>;
}
