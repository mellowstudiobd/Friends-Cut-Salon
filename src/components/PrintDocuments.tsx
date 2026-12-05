import { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { Download, Printer, X } from 'lucide-react';
import type { Appointment, Language, PosSale, SalonSettings } from '../types/salon';
import { formatBDT, formatDateDhaka, minutesToTimeLabel } from '../utils/formatters';
import { BrandLogo } from './BrandLogo';

export type PrintLayoutMode = '80mm' | '58mm' | 'a4' | 'confirmation';

interface PrintReceiptModalProps {
  mode: PrintLayoutMode;
  onChangeMode?: (m: PrintLayoutMode) => void;
  onClose: () => void;
  settings: SalonSettings;
  lang: Language;
  sale?: PosSale | null;
  appointment?: Appointment | null;
}

export function PrintReceiptModal({
  mode,
  onChangeMode,
  onClose,
  settings,
  lang,
  sale,
  appointment,
}: PrintReceiptModalProps) {
  const printRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!printRef.current) return;
    setExporting(true);
    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      const dataUrl = await toPng(printRef.current, {
        backgroundColor: '#ffffff',
        pixelRatio: 2.5,
      });
      const isThermal = mode === '80mm' || mode === '58mm';
      const widthMm = mode === '58mm' ? 58 : mode === '80mm' ? 80 : 210;
      const elHeightPx = printRef.current.offsetHeight;
      const elWidthPx = printRef.current.offsetWidth || 300;
      const heightMm = Math.max(80, Math.ceil((elHeightPx / elWidthPx) * widthMm) + 10);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: isThermal ? [widthMm, heightMm] : 'a4',
      });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = isThermal ? 2 : 10;
      const imgW = pageW - margin * 2;
      const imgH = (elHeightPx / elWidthPx) * imgW;

      if (isThermal || imgH <= pageH - margin * 2) {
        pdf.addImage(dataUrl, 'PNG', margin, margin, imgW, imgH);
      } else {
        const usableH = pageH - margin * 2;
        const pageCount = Math.ceil(imgH / usableH);
        for (let p = 0; p < pageCount; p++) {
          if (p > 0) pdf.addPage();
          pdf.addImage(dataUrl, 'PNG', margin, margin - p * usableH, imgW, imgH);
          pdf.setFillColor(255, 255, 255);
          pdf.rect(0, 0, pageW, margin, 'F');
          pdf.rect(0, pageH - margin, pageW, margin, 'F');
        }
      }

      const docName = sale?.invoiceNumber || appointment?.bookingCode || 'friends-cut-document';
      pdf.save(`${docName}_${mode}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  const widthClass =
    mode === '58mm'
      ? 'w-[58mm] max-w-full text-[11px]'
      : mode === '80mm'
        ? 'w-[80mm] max-w-full text-xs'
        : 'w-full max-w-[740px] text-sm';

  const printAreaClass =
    mode === '58mm' ? 'print-58mm' : mode === '80mm' ? 'print-80mm' : 'print-a4';

  return (
    <div className="print-modal-backdrop fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="print-modal-card bg-white border border-slate-200 rounded-xl shadow-xl max-w-4xl w-full overflow-hidden my-6">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">Print & PDF Preview</span>
            {onChangeMode && (
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg ml-2">
                {(['80mm', '58mm', 'a4'] as PrintLayoutMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeMode(m)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      mode === m
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Generating PDF...' : 'Download PDF (EN/বাংলা)'}
            </button>
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Surface */}
        <div className="p-6 bg-slate-100 flex justify-center overflow-x-auto">
          <div
            id="print-area"
            ref={printRef}
            className={`${printAreaClass} ${widthClass} bg-white text-slate-950 p-5 border border-slate-200 mx-auto`}
          >
            {/* Header */}
            <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
              <div className="flex justify-center mb-2">
                <BrandLogo logoUrl={settings.logoUrl} salonName={settings.salonName} size="sm" variant="light" />
              </div>
              <h2 className="font-bold text-base tracking-tight">
                {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName}
              </h2>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                {lang === 'bn' && settings.addressBn ? settings.addressBn : settings.address}
              </p>
              <p className="text-[11px] font-mono-tabular text-slate-700 mt-0.5">{settings.phone}</p>
            </div>

            {sale ? (
              <div className="space-y-3">
                <div className="flex justify-between text-[11px] font-mono-tabular">
                  <span>Invoice: <strong>{sale.invoiceNumber}</strong></span>
                  <span>{formatDateDhaka(sale.dateStr, lang)}</span>
                </div>
                <div className="text-[11px] border-b border-dashed border-slate-300 pb-2">
                  <div>Customer: <strong>{sale.customerName || 'Walk-in Guest'}</strong></div>
                  {sale.customerPhone && <div>Phone: {sale.customerPhone}</div>}
                </div>

                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-300 text-[10px] uppercase text-slate-600">
                      <th className="py-1">Item</th>
                      <th className="py-1 text-center">Qty</th>
                      <th className="py-1 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sale.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-2">
                          <div className="font-medium">{item.name}</div>
                          {item.staffName && (
                            <div className="text-[10px] text-slate-500">Barber: {item.staffName}</div>
                          )}
                        </td>
                        <td className="py-1.5 text-center font-mono-tabular">{item.quantity}</td>
                        <td className="py-1.5 text-right font-mono-tabular">
                          {formatBDT(item.lineTotalPoisha, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 font-mono-tabular">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{formatBDT(sale.subtotalPoisha, lang)}</span>
                  </div>
                  {sale.discountPoisha > 0 && (
                    <div className="flex justify-between text-slate-700">
                      <span>Discount</span>
                      <span>-{formatBDT(sale.discountPoisha, lang)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1">
                    <span>Total</span>
                    <span>{formatBDT(sale.totalPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-700">
                    <span>Paid ({sale.paymentStatus.toUpperCase()})</span>
                    <span>{formatBDT(sale.paidPoisha, lang)}</span>
                  </div>
                  {sale.paidPoisha < sale.totalPoisha && (
                    <div className="flex justify-between text-[11px] font-semibold text-amber-700">
                      <span>Balance Due</span>
                      <span>{formatBDT(sale.totalPoisha - sale.paidPoisha, lang)}</span>
                    </div>
                  )}
                  {(sale.refundedPoisha || 0) > 0 && (
                    <div className="flex justify-between text-[11px] font-semibold text-rose-700">
                      <span>Refunded</span>
                      <span>-{formatBDT(sale.refundedPoisha || 0, lang)}</span>
                    </div>
                  )}
                </div>

                {sale.paymentMethodsSummary && sale.paymentMethodsSummary.length > 0 && (
                  <div className="border-t border-dashed border-slate-300 pt-2 space-y-0.5 text-[11px]">
                    <div className="font-semibold text-slate-700">Payment Breakdown</div>
                    {sale.paymentMethodsSummary.map((p, idx) => (
                      <div key={idx} className="flex justify-between font-mono-tabular">
                        <span className="uppercase">{p.method.replace('_', ' ')}</span>
                        <span>{formatBDT(p.amountPoisha, lang)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {sale.notes && (
                  <div className="border-t border-dashed border-slate-300 pt-2 text-[10px] text-slate-600 break-words">
                    {sale.notes}
                  </div>
                )}
              </div>
            ) : appointment ? (
              <div className="space-y-3">
                <div className="text-center py-2 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-[11px] text-slate-500">Booking Confirmation Code</div>
                  <div className="font-mono-tabular text-lg font-bold">{appointment.bookingCode}</div>
                </div>
                <div className="space-y-1.5 text-xs border-b border-dashed border-slate-300 pb-3">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer</span>
                    <span className="font-semibold">{appointment.customerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Phone</span>
                    <span className="font-mono-tabular">{appointment.customerPhone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Barber</span>
                    <span className="font-semibold">{appointment.staffName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date</span>
                    <span className="font-mono-tabular">{formatDateDhaka(appointment.dateStr, lang)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Time</span>
                    <span className="font-mono-tabular">
                      {minutesToTimeLabel(appointment.startMin, lang)} –{' '}
                      {minutesToTimeLabel(appointment.endMin, lang)}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold mb-1">Reserved Services</div>
                  <div className="space-y-1">
                    {(appointment.serviceSummary || []).map((s, idx) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span>{lang === 'bn' && s.nameBn ? s.nameBn : s.name}</span>
                        <span className="font-mono-tabular">{formatBDT(s.pricePoisha, lang)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-slate-300 pt-2 flex justify-between font-bold">
                  <span>Estimated Total</span>
                  <span className="font-mono-tabular">{formatBDT(appointment.totalPricePoisha, lang)}</span>
                </div>
              </div>
            ) : null}

            <div className="border-t border-dashed border-slate-300 mt-4 pt-3 text-center text-[10px] text-slate-500 space-y-1">
              <p>{settings.receiptFooter || 'Thank you for visiting Friends Cut Salon.'}</p>
              <p>{settings.developerCredit || 'Designed & Developed by Mellow Studio'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
