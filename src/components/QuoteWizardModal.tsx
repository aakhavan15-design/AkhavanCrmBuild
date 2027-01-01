import { guard, useCan } from '../hooks/useCan';
import { formatNumber, formatMoney } from '../lib/format';
import { computeQuoteTax } from '../lib/taxRate';
import React, { useState, useEffect, useRef } from 'react';
import { AppState, Quote, ID, DraftQuoteState } from '../types';
import { generateId, nextSequenceNumber, formatCurrency, parsePersianNumber, formatInputCurrency, cleanNumericInput, cn } from '../lib/utils';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { CheckCircle2, ChevronRight, ChevronLeft, Trash2, Printer, Percent, ShieldCheck, FileText, Save } from 'lucide-react';
import { CustomerInvoicePrint } from './PrintLayouts';
import { SearchableSelect, type SelectOption } from './ui/SearchableSelect';
import { InputControl, Checkbox } from './ui/Input';
import { getActiveDataProvider } from '../services/dataProvider';
import { toast } from './ui/Toast';
import { dataSyncController } from '../services/dataSyncController';
import { computeOrderBalance, resolvePriceClassLabels, PRICE_CLASS_CODES, isRialCurrencyCode } from '../lib/cpqEngine';
import { prefillQuoteLinesFromErpOrder } from '../lib/cpqOrderPrefill';
import { QuotePricingStep, lineToBalanceInput } from './quote/QuotePricingStep';
import { OrderBalanceBar, formatSignedAmount } from './quote/OrderBalanceBar';
import { isNegotiableErpOrder } from '../lib/phase2Flow';

interface QuoteWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceOrderId?: string;
  state: AppState;
  updateState: (updater: (draft: AppState) => AppState | void) => void;
  onQuoteCreated?: (quoteId: ID) => void;
}


export function QuoteWizardModal({ isOpen, onClose, sourceOrderId, state, updateState, onQuoteCreated }: QuoteWizardModalProps) {
  const [creating,setCreating]=useState(false);
  const creationBusy=useRef(false);
  const creationAttempt=useRef<{key:string;quote:Quote}|null>(null);
  const draftState = state.draftQuote;
  const orgConfig = ((state.settings as Record<string, unknown> | undefined)?.orgConfig ?? {}) as Record<string, unknown>;
  const configuredTaxRaw = orgConfig.taxRatePercent;
  const configuredTaxRate = configuredTaxRaw !== undefined && configuredTaxRaw !== null && String(configuredTaxRaw).trim() !== '' && Number.isFinite(Number(configuredTaxRaw)) && Number(configuredTaxRaw) >= 0 && Number(configuredTaxRaw) <= 100
    ? Number(configuredTaxRaw) : null;
  const configuredValidityDays = Number(orgConfig.quoteValidityDays);
  const defaultValidityDays = Number.isFinite(configuredValidityDays) && configuredValidityDays > 0 ? String(configuredValidityDays) : '';
  const { canOn } = useCan(state, updateState);
  const visibleAccounts = (state.accounts || []).filter(account => canOn('accounts', 'VIEW', {
    ownerId: account.ownerId, branchId: account.branchId, territoryId: account.territoryId, teamId: account.teamId, tenantId: account.tenantId
  }));
  const sourceOrders = (state.salesOrders || []) as Array<Record<string, unknown>>;
  const sourceOrder = sourceOrderId ? sourceOrders.find((order: Record<string, unknown>) => [order.id, order.externalOrderId, order.externalId].some(value => String(value ?? '') === sourceOrderId) && isNegotiableErpOrder(order)) : undefined;
  const draftCustomerId = draftState?.selectedCustomerId || state.activeContextAccountId || '';
  const defaultCustomerId = visibleAccounts.some(account => account.id === draftCustomerId) ? draftCustomerId : (visibleAccounts[0]?.id || '');

  const draftStep = draftState?.step;
  const [step, setStep] = useState(draftStep === 2 || draftStep === 3 || draftStep === 4 ? draftStep : 1);
  const [selectedCustomerId, setSelectedCustomerId] = useState<ID>(defaultCustomerId);
  useEffect(() => { const customerId = String(sourceOrder?.accountId ?? sourceOrder?.customerId ?? ''); if (isOpen && sourceOrder && visibleAccounts.some(account => account.id === customerId)) setSelectedCustomerId(customerId); }, [isOpen, sourceOrderId]);
  const [projectTitle, setProjectTitle] = useState(draftState?.projectTitle || '');
  const [validUntilDays, setValidUntilDays] = useState(draftState?.validUntilDays ?? defaultValidityDays);

  const [lines, setLines] = useState<DraftQuoteState['lines']>(draftState?.lines || []);
  const [sourceOrderUnmappedCount, setSourceOrderUnmappedCount] = useState(0);
  const [sourceOrderLineCount, setSourceOrderLineCount] = useState(0);
  const sourceOrderPrefillKey = useRef<string | null>(null);
  // کلاس قیمت سفارش: پیش‌فرض از مشتری (ERP)، قابل تغییر؛ نام کلاس‌ها از ERP یا تعاریف پایه می‌آید.
  const priceClassLabels = resolvePriceClassLabels(orgConfig.priceClassLabels as Record<string, unknown> | undefined, state.externalProducts);
  const customerDefaultClass = (code: unknown) => (typeof code === 'string' && (PRICE_CLASS_CODES as readonly string[]).includes(code) ? code : undefined);
  const [priceClassCode, setPriceClassCode] = useState<string>(
    draftState?.priceClassCode || customerDefaultClass(sourceOrder?.priceClassCode) || customerDefaultClass(visibleAccounts.find(a => a.id === defaultCustomerId)?.priceClassCode) || PRICE_CLASS_CODES[0]
  );
  const handleCustomerChange = (id: ID) => {
    setSelectedCustomerId(id);
    const cls = customerDefaultClass(visibleAccounts.find(a => a.id === id)?.priceClassCode) || PRICE_CLASS_CODES[0];
    handlePriceClassChange(cls);
  };
  // کلاس قیمت در سطح کل پیش‌فاکتور است؛ تغییر آن مرجع ERP همه اقلام را هم‌زمان تازه می‌کند.
  const handlePriceClassChange = (code: string) => {
    if (!(PRICE_CLASS_CODES as readonly string[]).includes(code)) return;
    setPriceClassCode(code);
    setLines(prev => {
      const next = prev.map(line => {
        const product = state.externalProducts.find(item => item.id === line.productId);
        const entry = product?.priceClasses?.[code as keyof NonNullable<typeof product.priceClasses>];
        const classPrice = entry?.unitPrice != null && Number.isSafeInteger(entry.unitPrice) && entry.unitPrice > 0 ? entry.unitPrice : null;
        const rawCurrency = entry?.currencyCode ?? product?.currencyCode ?? 'IRR';
        return { ...line, erpClassUnitPrice: classPrice, erpClassCurrencyCode: classPrice ? (isRialCurrencyCode(rawCurrency) ? 'IRR' : String(rawCurrency)) : null };
      });
      const balance = computeOrderBalance(next.map((line, index) => lineToBalanceInput(line, String(index))));
      return next.map((line, index) => ({ ...line, lineVariance: balance.lines[index]?.variance ?? null, balanceStatus: balance.lines[index]?.status ?? 'REFERENCE_UNKNOWN' }));
    });
  };


  // CPQ از سفارش ERP باید ردیف‌های سفارش را پیش‌پر کند؛ ردیف نامنطبق هرگز بی‌صدا حذف نمی‌شود.
  useEffect(() => {
    if (!isOpen) { sourceOrderPrefillKey.current = null; return; }
    if (!sourceOrderId || !sourceOrder || sourceOrderPrefillKey.current === sourceOrderId) return;
    sourceOrderPrefillKey.current = sourceOrderId;
    const customerId = String(sourceOrder.accountId ?? sourceOrder.customerId ?? '');
    const customer = visibleAccounts.find(a => a.id === customerId);
    if (customer) setSelectedCustomerId(customerId);
    const customerClass = customerDefaultClass(customer?.priceClassCode);
    const sourceClass = customerDefaultClass(sourceOrder.priceClassCode) || customerClass || priceClassCode;
    if (sourceClass !== priceClassCode) setPriceClassCode(sourceClass);
    const mapped = prefillQuoteLinesFromErpOrder(sourceOrder, state.externalProducts || [], sourceClass);
    setSourceOrderLineCount(mapped.sourceLineCount);
    setSourceOrderUnmappedCount(mapped.unmappedCount);
    if (draftState?.sourceOrderId === sourceOrderId && draftState.lines.length > 0) return;
    setLines(mapped.lines);
    setProjectTitle(`پیشنهاد فروش سفارش ${String(sourceOrder.orderNumber ?? sourceOrder.documentNumber ?? sourceOrderId)}`);
    setStep(2);
    if (mapped.unmappedCount > 0) {
      toast.warning(`${mapped.unmappedCount} قلم از ${mapped.sourceLineCount} قلم سفارش سامانه مالی به کالای مرجع یا قیمت ریالی نگاشت نشد؛ ثبت پیشنهاد تا رفع مغایرت متوقف است.`);
    }
  }, [isOpen, sourceOrderId, sourceOrder, state.externalProducts, visibleAccounts, draftState?.sourceOrderId, draftState?.lines, priceClassCode]);

  const [discountPercent, setDiscountPercent] = useState(draftState?.discountPercent || '0');
  const [applyTax, setApplyTax] = useState(draftState?.applyTax ?? true);
  const [paymentTerms, setPaymentTerms] = useState(draftState?.paymentTerms ?? (typeof orgConfig.defaultQuotePaymentTerms === 'string' ? orgConfig.defaultQuotePaymentTerms : ''));
  const [deliveryTerms, setDeliveryTerms] = useState(draftState?.deliveryTerms ?? (typeof orgConfig.defaultQuoteDeliveryTerms === 'string' ? orgConfig.defaultQuoteDeliveryTerms : ''));
  const [quoteNotes, setQuoteNotes] = useState(draftState?.quoteNotes || '');

  const [createdQuote, setCreatedQuote] = useState<Quote | null>(null);

  useEffect(() => {
    if (isOpen && step < 4) {
      const timeout = setTimeout(() => {
        updateState(draft => {
          draft.draftQuote = {
            step, selectedCustomerId, projectTitle, validUntilDays, lines, priceClassCode, sourceOrderId,
            discountPercent, applyTax, paymentTerms, deliveryTerms, quoteNotes
          };
        });
      }, 1000);
      return () => clearTimeout(timeout);
    }
  }, [step, selectedCustomerId, projectTitle, validUntilDays, lines, priceClassCode, discountPercent, applyTax, paymentTerms, deliveryTerms, quoteNotes, isOpen, updateState]);

  if (!isOpen) return null;

  const selectedCustomer = visibleAccounts.find(a => a.id === selectedCustomerId);
  const customerOptions: SelectOption[] = visibleAccounts.map(account => ({ value: account.id, label: account.name, subLabel: [account.code, account.city, account.phone].filter(Boolean).join(' · '), keywords: [account.address, account.nationalId].filter(Boolean).join(' ') }));

  // تراز نسبت به کلاس قیمت منتخب — منبع واحد: cpqEngine.computeOrderBalance (همان منطق نوار زندهٔ مرحلهٔ اقلام)
  const orderBalance = computeOrderBalance(lines.map((l, i) => lineToBalanceInput(l, String(i))));
  const invalidPricingLine = lines.some(l => !Number.isSafeInteger(l.quantity) || l.quantity <= 0 || !Number.isSafeInteger(l.unitPrice) || l.unitPrice <= 0 || !Number.isSafeInteger(l.lineTotal) || l.lineTotal <= 0);
  const negativeBalance = orderBalance.state === 'NEGATIVE';
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const knownCostLines = lines.filter(line => Number.isFinite(line.costPrice) && line.costPrice > 0);
  const costsComplete = lines.length > 0 && knownCostLines.length === lines.length;
  const totalCost = knownCostLines.reduce((sum, l) => sum + (l.costPrice * l.quantity), 0);
  const discountNumber = Number(discountPercent);
  const discountValid = Number.isFinite(discountNumber) && discountNumber >= 0 && discountNumber <= 100;
  const discountVal = Math.round((subtotal * (discountValid ? discountNumber : 0)) / 100);
  const taxableAmount = Math.max(0, subtotal - discountVal);
  // مالیات هر سطر با نرخ همان کالا از ERP؛ نرخ سازمانی فقط جایگزین کالای بدون نرخ است.
  const taxResult = computeQuoteTax(lines, discountVal, new Map((state.externalProducts || []).map(p => [p.id, p])), configuredTaxRate);
  const taxKnown = taxResult.amount !== null;
  const taxVal = applyTax && taxResult.amount !== null ? taxResult.amount : 0;
  const grandTotal = taxableAmount + taxVal;
  const grossProfit = costsComplete ? taxableAmount - totalCost : null;
  const marginPercent = grossProfit !== null && taxableAmount > 0 ? Math.round((grossProfit / taxableAmount) * 1000) / 10 : 0;

  const notifyInvalidLine = () => {
    updateState(draft => {
      if (!draft.notifications) draft.notifications = [];
      draft.notifications.push({
        id: generateId(), title: 'مقادیر قلم نامعتبر است',
        message: 'تعداد باید عدد صحیح مثبت و قیمت واحد باید مبلغ معتبر بزرگ‌تر از صفر باشد. مقدار نامعتبر با پیش‌فرض جایگزین نشد.',
        type: 'WARNING', read: false, createdAt: new Date().toISOString(), linkTab: 'quotes'
      });
    });
  };

  const handleFinishAndCreate = async () => {
    if (creationBusy.current) return;
    if (!guard(state, updateState, 'quotes', 'CREATE', 'صدور پیش‌فاکتور')) return;
    if (!selectedCustomerId || !visibleAccounts.some(account => account.id === selectedCustomerId) || lines.length === 0) return;
    if (sourceOrderId && (!sourceOrder || !isNegotiableErpOrder(sourceOrder as Record<string, unknown>))) { toast.warning('سفارش سامانه مالی دیگر واجد شرایط مذاکره نیست؛ پیشنهاد ساخته نشد.'); return; }
    if (sourceOrderId && sourceOrderLineCount > 0 && sourceOrderUnmappedCount > 0) { toast.warning(`${sourceOrderUnmappedCount} قلم سفارش سامانه مالی هنوز نگاشت معتبر ندارد؛ ثبت پیشنهاد متوقف شد.`); return; }
    if (invalidPricingLine || lines.some(line => !line.erpClassCurrencyCode) || orderBalance.currencyMismatch) { notifyInvalidLine(); return; }
    if (![subtotal, totalCost, discountVal, grandTotal].every(Number.isSafeInteger) || subtotal < 0 || grandTotal <= 0) { toast.error('مبلغ سفارش از محدوده عدد صحیح امن خارج است؛ مقادیر را کاهش دهید.'); return; }
    if (!discountValid) {
      updateState(draft => { if (!draft.notifications) draft.notifications = []; draft.notifications.push({ id: generateId(), title: 'درصد تخفیف نامعتبر است', message: 'درصد تخفیف باید عددی بین صفر تا صد باشد.', type: 'WARNING', read: false, createdAt: new Date().toISOString(), linkTab: 'quotes' }); });
      return;
    }
    if (applyTax && !taxKnown) {
      updateState(draft => { if (!draft.notifications) draft.notifications = []; draft.notifications.push({ id: generateId(), title: 'نرخ مالیات تعریف نشده است', message: 'نرخ مالیات دست‌کم یک کالا از سامانه مالی نیامده است؛ نرخ کالا را در تعریف کالا از سامانه مالی بگیرید یا نرخ جایگزین را در تنظیمات تعریف کنید. نرخ فرضی اعمال نشد.', type: 'WARNING', read: false, createdAt: new Date().toISOString(), linkTab: 'settings' }); });
      return;
    }
    if (validUntilDays.trim() !== '' && (!Number.isInteger(Number(validUntilDays)) || Number(validUntilDays) <= 0)) {
      updateState(draft => { if (!draft.notifications) draft.notifications = []; draft.notifications.push({ id: generateId(), title: 'مدت اعتبار نامعتبر است', message: 'مدت اعتبار باید خالی یا عددی بزرگ‌تر از صفر باشد.', type: 'WARNING', read: false, createdAt: new Date().toISOString(), linkTab: 'quotes' }); });
      return;
    }
    if (!state.currentUserId) return;
    // نبود قیمت کلاس برای حتی یک قلم، تراز را ناقص می‌کند و اجازه ثبت پیشنهاد نمی‌دهد.
    if (orderBalance.excludedLineCount > 0) { toast.error(`${formatNumber(orderBalance.excludedLineCount)} قلم قیمت کلاس منتخب ریالی و معتبر ندارد؛ ابتدا قیمت مرجع کالا را از سامانه مالی دریافت کنید.`); return; }
    // تراز منفی هشدار دارد، اما امکان ثبت پیشنهاد برای بررسی و جبران در اقلام دیگر حفظ می‌شود.
    if (negativeBalance) {
      const parts = [
        negativeBalance ? `اختلاف سفارش با کلاس قیمت منتخب منفی است (کسری ${formatNumber(Math.abs(orderBalance.total))} ${orderBalance.currencyCode || 'واحد پول نامشخص'}).` : '',
        'پیش‌فاکتور برای بررسی/تأیید ثبت می‌شود. ادامه می‌دهید؟'
      ].filter(Boolean);
      if (!confirm(parts.join('\n'))) return;
    }
    const newId = generateId();
    const newQuoteNum = nextSequenceNumber('QT-', (state.quotes || []).map(x => x.quoteNumber), 1001);
    const creator = state.users.find(user => user.id === state.currentUserId);

    const provider=getActiveDataProvider();
    const remote=provider.name==='SQLSERVER_BACKEND';
    const engine=dataSyncController.getEngine();
    let finalQuote: Quote = {
      id: newId,
      quoteNumber: newQuoteNum,
      accountId: selectedCustomerId,
      customerId: selectedCustomerId,
      ownerId: state.currentUserId,
      branchId: creator?.branchId,
      territoryId: creator?.territoryId,
      teamId: creator?.teamId,
      tenantId: creator?.tenantId,
      status: remote ? 'DRAFT' : !costsComplete || negativeBalance || marginPercent < (state.settings?.quoteApprovalMarginThreshold || 15) ? 'PENDING_APPROVAL' : 'APPROVED',
      lines: lines.map(l => ({
        id: generateId(),
        productId: l.productId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        costPrice: l.costPrice,
        lineTotal: l.lineTotal,
        // اسنپ‌شات تراز: تغییر بعدی قیمت ERP تاریخچهٔ این سفارش را عوض نمی‌کند.
        erpClassUnitPrice: l.erpClassUnitPrice ?? null,
        cartonQuantity: l.cartonQuantity ?? null,
        unitsPerCarton: l.unitsPerCarton ?? null,
        quantityMode: l.quantityMode ?? null,
        lineVariance: l.lineVariance ?? null,
        balanceStatus: l.balanceStatus
      })),
      currencyCode: 'IRR',
      priceClassCode,
      externalOrderId: sourceOrder ? String(sourceOrder.externalOrderId ?? sourceOrder.externalId ?? sourceOrder.id) : undefined,
      orderBalance: orderBalance.state === 'UNKNOWN' ? null : orderBalance.total,
      orderBalanceState: orderBalance.state,
      totalAmount: grandTotal,
      discountAmount: discountVal,
      taxAmount: taxVal,
      marginPercent,
      marginCompleteness: costsComplete ? 'KNOWN' : knownCostLines.length ? 'PARTIAL' : 'UNKNOWN',
      validUntil: validUntilDays.trim() ? new Date(Date.now() + Number(validUntilDays) * 86400000).toISOString().slice(0, 10) : undefined,
      notes: [projectTitle.trim() ? `عنوان: ${projectTitle.trim()}` : '', paymentTerms.trim() ? `شرایط پرداخت: ${paymentTerms.trim()}` : '', deliveryTerms.trim() ? `تحویل: ${deliveryTerms.trim()}` : '', quoteNotes.trim() ? `توضیحات: ${quoteNotes.trim()}` : ''].filter(Boolean).join(' | '),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (remote) {
      const key=JSON.stringify([state.currentUserId,selectedCustomerId,priceClassCode,lines,projectTitle,paymentTerms,deliveryTerms,quoteNotes,validUntilDays,discountVal,applyTax,taxVal,grandTotal]);
      const pending=creationAttempt.current?.key===key ? creationAttempt.current.quote : finalQuote;
      creationAttempt.current={key,quote:pending};
      creationBusy.current=true;
      setCreating(true);
      try {
        finalQuote=await provider.createQuote(pending);
        if (finalQuote?.id!==pending.id) throw new Error('رسید ذخیره پیشنهاد فروش دریافت نشد.');
        if (engine!==dataSyncController.getEngine()) return;
        if (!engine?.acknowledgeRecord('quotes',finalQuote)) await dataSyncController.retrieveFromSqlServer();
        creationAttempt.current=null;
      } catch (cause) {
        toast.warning(cause instanceof Error ? cause.message : 'ثبت پیش‌فاکتور ممکن نشد.');
        return;
      } finally {
        creationBusy.current=false;
        setCreating(false);
      }
    }
    updateState(draft => {
      if (!draft.quotes) draft.quotes = [];
      if (!remote) draft.quotes = [finalQuote,...draft.quotes.filter(quote=>quote.id!==finalQuote.id)];
      draft.activeContextAccountId = selectedCustomerId;
      draft.draftQuote = null;
      if (!draft.auditLogs) draft.auditLogs = [];
      draft.auditLogs.push({
        id: generateId(),
        action: 'QUOTE_CREATED',
        entityType: 'QUOTE',
        entityId: finalQuote.id,
        details: `پیش‌فاکتور ${finalQuote.quoteNumber} ثبت شد`,
        actor: state.users?.find(u => u.id === state.currentUserId)?.name || 'System',
        createdAt: new Date().toISOString()
      });
    });

    setCreatedQuote(finalQuote);
    setStep(4);
    if (onQuoteCreated) onQuoteCreated(finalQuote.id);
  };

  const handleClearDraft = () => {
    if (!guard(state, updateState, 'quotes', 'CREATE', 'پاک‌کردن پیش‌نویس')) return;
    if(confirm('آیا از پاک کردن اطلاعات پیش‌نویس اطمینان دارید؟')) {
      updateState(draft => { draft.draftQuote = null; });
      setStep(1);
      setLines([]);
      setProjectTitle('');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={()=>{if(!creating)onClose();}}
      title="پیشنهاد فروش قیمت‌گذاری"
      subtitle={`مرحله ${step} از ۴`}
      size="xl"
      footer={
        step < 4 ? (
          <div className="w-full space-y-2">
            {step >= 2 && <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-lg bg-canvas p-2 text-center" data-testid="quote-sticky-summary">
              <div><span className="block text-micro text-text-secondary">اقلام</span><b className="text-caption">{formatNumber(lines.length)}</b></div>
              <div><span className="block text-micro text-text-secondary">کارتن</span><b className="text-caption">{lines.length && lines.every(line => line.quantityMode === 'CARTON' && line.cartonQuantity != null) ? formatNumber(lines.reduce((sum, line) => sum + (line.cartonQuantity || 0), 0)) : '—'}</b></div>
              <div><span className="block text-micro text-text-secondary">واحد پایه</span><b className="text-caption">{formatNumber(lines.reduce((sum, line) => sum + line.quantity, 0))}</b></div>
              <div><span className="block text-micro text-text-secondary">وزن</span><b className="text-caption">{(() => { const weights = lines.map(line => { const product = state.externalProducts.find(item => item.id === line.productId); return Number(product?.unitWeightKg); }); return weights.length && weights.every(weight => Number.isFinite(weight) && weight > 0) ? `${formatNumber(lines.reduce((sum, line, index) => sum + line.quantity * weights[index], 0))} کیلو` : 'نامشخص'; })()}</b></div>
              <div><span className="block text-micro text-text-secondary">قابل پرداخت</span><b className="text-caption font-mono">{formatNumber(grandTotal)} ریال</b></div>
              <div><span className="block text-micro text-text-secondary">تراز کل</span><b className={cn('text-caption font-mono', orderBalance.state === 'NEGATIVE' ? 'text-danger' : orderBalance.state === 'POSITIVE' ? 'text-success' : 'text-text-secondary')}>{orderBalance.state === 'UNKNOWN' ? '—' : `${formatSignedAmount(orderBalance.total)} ریال`}</b></div>
            </div>}
            <div className="flex justify-between items-center w-full">
              <div className="flex gap-2"><Button variant="ghost" size="sm" onClick={handleClearDraft} className="text-danger hover:bg-danger-soft"><Trash2 size={16} className="ml-1" /> پاک کردن پیش‌نویس</Button></div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={onClose} disabled={creating}>انصراف</Button>
                {step > 1 && <Button variant="outline" size="sm" disabled={creating} onClick={() => setStep(s => Math.max(1, s - 1))}><ChevronRight size={16} className="ml-1" /> مرحله قبل</Button>}
                {step < 3 ? <Button variant="primary" size="sm" onClick={() => setStep(s => Math.min(3, s + 1))}>مرحله بعد <ChevronLeft size={16} className="mr-1" /></Button> : <Button variant="primary" size="sm" loading={creating} onClick={handleFinishAndCreate} className="bg-primary hover:bg-primary-hover"><FileText size={16} className="ml-1" /> ذخیره پیشنهاد فروش</Button>}
              </div>
            </div>
          </div>
        ) : <Button variant="outline" onClick={onClose}>اتمام و بازگشت</Button>
      }
    >
      <div className="space-y-6" dir="rtl">
        <div className="flex items-center justify-between border-b border-border pb-4">
          {[
            { num: 1, label: 'مشتری و پروژه' },
            { num: 2, label: 'اقلام و متراژ' },
            { num: 3, label: 'شرایط و مارجین' },
            { num: 4, label: 'صدور و چاپ' }
          ].map((s) => (
            <div key={s.num} className="flex items-center gap-2">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${step === s.num ? 'bg-primary text-white shadow-sm' : step > s.num ? 'bg-primary/10 text-primary' : 'bg-canvas text-text-secondary'}`}>
                {step > s.num ? '✓' : s.num}
              </div>
              <span className={`text-xs font-bold hidden sm:inline ${step === s.num ? 'text-text-main' : 'text-text-secondary'}`}>
                {s.label}
              </span>
            </div>
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-text-main mb-1.5">انتخاب طرف حساب / مشتری سازمانی *</label>
              <SearchableSelect options={customerOptions} value={selectedCustomerId} onChange={handleCustomerChange}
                placeholder="انتخاب مشتری از فهرست مجاز" searchPlaceholder="نام، کد، شهر یا شماره تماس مشتری..." emptyText="مشتری مجازی مطابق جست‌وجو پیدا نشد" ariaLabel="جست‌وجوی مشتری" />
            </div>
            {selectedCustomer && (
              <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-main">اطلاعات حساب:</span>
                  <span className="text-primary font-bold">{selectedCustomer.name}</span>
                </div>
                <div className="flex justify-between text-text-secondary">
                  <span>سقف اعتبار مالی:</span>
                  <span className="font-mono font-bold text-text-main">{formatMoney(selectedCustomer.creditLimit || 0, selectedCustomer.currencyCode || 'واحد پول نامشخص')}</span>
                </div>
                <div className="flex justify-between text-text-secondary">
                  <span>آدرس و نشانی تحویل:</span>
                  <span className="truncate max-w-(--size-280)">{selectedCustomer.address || 'ثبت نشده'}</span>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">عنوان پروژه / فرصت تجاری</label>
                <InputControl aria-label="عنوان پروژه / فرصت تجاری" type="text" placeholder="مثال: فاز دوم پروژه اداری تجاری وزرا" value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)}  />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">اعتبار پیش‌فاکتور (روز، اختیاری)</label>
                <InputControl aria-label="اعتبار پیش‌فاکتور (روز، اختیاری)" type="number" min="1" value={validUntilDays} onChange={(e) => setValidUntilDays(e.target.value)}  placeholder="بدون انقضا" />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <>
          {sourceOrder && <div className="rounded-lg border border-primary/20 bg-primary/5 p-2 text-caption text-text-secondary">پیشنهاد فروش قیمت‌گذاری برای سفارش سامانه مالی <b className="font-mono text-primary">{String(sourceOrder.orderNumber ?? sourceOrder.documentNumber ?? sourceOrder.externalOrderId ?? sourceOrder.id)}</b> · سفارش اصلی بدون تغییر باقی می‌ماند. {sourceOrderLineCount > 0 ? `${formatNumber(sourceOrderLineCount - sourceOrderUnmappedCount)} از ${formatNumber(sourceOrderLineCount)} قلم نگاشت شد.` : 'ردیف‌های سفارش از منبع دریافت نشده‌اند؛ اقلام را دستی اضافه کنید.'}</div>}
          <QuotePricingStep
            products={state.externalProducts || []}
            priceClassLabels={priceClassLabels}
            priceClassCode={priceClassCode}
            onPriceClassChange={handlePriceClassChange}
            lines={lines}
            setLines={setLines}
            onInvalidAdd={notifyInvalidLine}
          />
          </>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <OrderBalanceBar balance={orderBalance} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">تخفیف کلی (درصد)</label>
                <div className="relative">
                  <InputControl aria-label="تخفیف کلی (درصد)" type="number" min="0" max="100" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)}  />
                  <Percent size={14} className="absolute left-3 top-3 text-text-secondary" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">مالیات بر ارزش افزوده</label>
                <div className="flex items-center gap-2 pt-2">
                  <Checkbox id="applyTax" checked={applyTax} disabled={!taxKnown} onChange={(e) => setApplyTax(e.target.checked)} className="w-4" />
                  <label htmlFor="applyTax" className="text-xs font-bold text-text-main cursor-pointer">{!taxKnown ? 'نرخ مالیات کالا نامشخص است' : `اعمال مالیات به‌تفکیک نرخ کالا (${taxResult.byRate.map(r => `${formatNumber(r.rate)}٪`).join('، ') || '—'})`}</label>
                </div>
                {!taxKnown && lines.length > 0 && <p className="mt-1 text-micro text-warning">نرخ فرضی اعمال نمی‌شود؛ نرخ مالیات این کالا(ها) از سامانه مالی نیامده است.</p>}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">شرایط تسویه</label>
                <InputControl aria-label="شرایط تسویه" type="text" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)}  />
              </div>
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">شرایط تحویل</label>
                <InputControl aria-label="شرایط تحویل" type="text" value={deliveryTerms} onChange={(e) => setDeliveryTerms(e.target.value)}  />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface px-3 py-2.5 space-y-2" data-testid="summary-balance">
              <div className="flex items-center justify-between gap-2"><span className="text-caption font-bold text-text-secondary">مبلغ قابل پرداخت</span><strong className="font-mono text-base text-text-main">{formatNumber(grandTotal)} ریال</strong></div>
              <div className="grid grid-cols-3 gap-2 text-micro text-text-secondary"><span>مبلغ خام: {formatNumber(subtotal)} ریال</span><span>تخفیف: {formatNumber(discountVal)} ریال</span><span>مالیات: {formatNumber(taxVal)} ریال</span></div>
              <div className="flex items-center justify-between border-t border-border pt-2"><span className="text-caption text-text-secondary">تراز کل نسبت به کلاس قیمت منتخب</span><strong className={cn('font-mono text-caption', orderBalance.state === 'NEGATIVE' ? 'text-danger' : orderBalance.state === 'POSITIVE' ? 'text-success' : 'text-text-secondary')}>{orderBalance.state === 'UNKNOWN' ? '—' : `${formatSignedAmount(orderBalance.total)} ریال`}</strong></div>
            </div>
          </div>
        )}

        {step === 4 && createdQuote && (
          <div className="space-y-4">
            <div className="bg-success-soft border border-success-line rounded-2xl p-4 text-center space-y-2">
              <div className="w-12 h-12 bg-success text-white rounded-full flex items-center justify-center mx-auto shadow-md">
                <CheckCircle2 size={24} />
              </div>
              <h3 className="text-base font-bold text-success">پیشنهاد فروش در سامانهٔ ارتباط با مشتری ذخیره شد</h3>
              <p className="text-xs text-text-secondary">شماره پیگیری: <span className="font-mono font-bold text-text-main">{createdQuote.quoteNumber}</span></p>
            </div>
            <div className="border border-border rounded-2xl p-4 bg-canvas max-h-(--size-340) overflow-y-auto">
              <CustomerInvoicePrint quote={createdQuote} state={state} />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
