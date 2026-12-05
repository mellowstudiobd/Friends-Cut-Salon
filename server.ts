import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

interface FirebaseConfigFile {
  projectId?: string;
}

let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseConfigFile;
    firebaseProjectId = cfg.projectId || '';
  }
} catch {
  firebaseProjectId = '';
}

// ---------------------------------------------------------------------------
// Sliding-window Rate Limiter (In-Memory)
// ---------------------------------------------------------------------------
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please pause briefly and try again.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

// ---------------------------------------------------------------------------
// Firebase ID Token RS256 Verification (Zero IAM Required)
// ---------------------------------------------------------------------------
let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google public certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlToBuffer(str: string): Buffer {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const base64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base64, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

async function verifyFirebaseBearer(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (!firebaseProjectId || payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, base64UrlToBuffer(parts[2]));
    if (!signatureValid) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      email_verified: payload.email_verified,
    };
  } catch {
    return null;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = await verifyFirebaseBearer(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  (req as Request & { authUser?: VerifiedFirebaseUser }).authUser = user;
  return next();
}

// ---------------------------------------------------------------------------
// Dhaka Timezone & Business Validation Helpers
// ---------------------------------------------------------------------------
function getDhakaTodayParts() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  return { dateStr, minutesFromMidnight: hour * 60 + minute };
}

function getDayKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return keys[dt.getUTCDay()];
}

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const trimmed = str.trimStart();
  const safe =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@')
      ? `'${str}`
      : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBdtServer(poisha: number): string {
  const safe = Math.round(Number(poisha || 0));
  const taka = safe / 100;
  const formatted = new Intl.NumberFormat('en-BD', {
    minimumFractionDigits: safe % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(taka);
  return `৳${formatted}`;
}

function getSmtpConfig(preferredFromEmail?: string) {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const host = (process.env.SMTP_HOST || (user ? 'smtp.gmail.com' : '')).trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const officialSender =
    (process.env.OFFICIAL_FROM_EMAIL || '').trim() ||
    user ||
    (preferredFromEmail || '').trim();
  const configured = Boolean(host && user && pass);
  return { configured, host, port, user, pass, officialSender };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', rateLimit(120, 60_000));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'Friends Cut Salon API',
      timezone: 'Asia/Dhaka',
      currency: 'BDT',
    });
  });

  // Server-side availability computation
  app.post('/api/bookings/compute-slots', rateLimit(60, 60_000), (req, res) => {
    const body = req.body || {};
    const dateStr = typeof body.dateStr === 'string' ? body.dateStr : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Invalid date format (YYYY-MM-DD required).' });
    }
    const totalDurationMins = Number(body.totalDurationMins || 0);
    const bufferMins = Math.max(0, Number(body.bufferMins || 0));
    const settings = body.settings || {};
    const candidateStaff = Array.isArray(body.candidateStaff) ? body.candidateStaff : [];
    const activeLocks = Array.isArray(body.activeLocks) ? body.activeLocks : [];

    if (totalDurationMins <= 0 || totalDurationMins > 480) {
      return res.status(400).json({ error: 'Invalid service duration.' });
    }

    const dayKey = getDayKey(dateStr);
    if (Array.isArray(settings.weeklyOffDays) && settings.weeklyOffDays.includes(dayKey)) {
      return res.json({ slots: [] });
    }
    if (Array.isArray(settings.holidays) && settings.holidays.includes(dateStr)) {
      return res.json({ slots: [] });
    }
    const salonDay = settings.openingHours?.[dayKey];
    if (!salonDay || !salonDay.isOpen) {
      return res.json({ slots: [] });
    }

    const dhakaNow = getDhakaTodayParts();
    const isToday = dateStr === dhakaNow.dateStr;
    const minStart = isToday
      ? dhakaNow.minutesFromMidnight + Number(settings.bookingLeadTimeMins ?? 30)
      : 0;
    const interval = Math.max(5, Number(settings.slotIntervalMins || 30));
    const span = totalDurationMins + bufferMins;
    const nowMs = Date.now();
    const slots: Array<{ startMin: number; endMin: number; availableStaffIds: string[] }> = [];

    for (
      let startMin = Number(salonDay.openMin);
      startMin + totalDurationMins <= Number(salonDay.closeMin);
      startMin += interval
    ) {
      if (startMin < minStart) continue;
      const endWithBuffer = Math.min(1440, startMin + span);
      const serviceEnd = startMin + totalDurationMins;
      const availableStaffIds: string[] = [];

      for (const barber of candidateStaff) {
        if (!barber?.isActive || !barber?.isBookable) continue;
        if (Array.isArray(barber.offDays) && barber.offDays.includes(dayKey)) continue;
        if (Array.isArray(barber.leaveDates) && barber.leaveDates.includes(dateStr)) continue;
        const bDay = barber.workingSchedule?.[dayKey] || salonDay;
        if (!bDay.isOpen) continue;
        if (startMin < Number(bDay.openMin) || serviceEnd > Number(bDay.closeMin)) continue;

        const hitsBreak = Array.isArray(barber.breakTimes)
          ? barber.breakTimes.some(
              (b: { startMin: number; endMin: number }) =>
                startMin < b.endMin && endWithBuffer > b.startMin
            )
          : false;
        if (hitsBreak) continue;

        const conflict = activeLocks.some((lock: any) => {
          if (lock.staffId !== barber.id || lock.dateStr !== dateStr) return false;
          if (lock.status === 'released') return false;
          if (lock.status === 'held' && Number(lock.expiresAtMs || 0) <= nowMs) return false;
          return startMin < Number(lock.endMin) && endWithBuffer > Number(lock.startMin);
        });
        if (conflict) continue;
        availableStaffIds.push(barber.id);
      }

      if (availableStaffIds.length > 0) {
        slots.push({ startMin, endMin: serviceEnd, availableStaffIds });
      }
    }

    return res.json({ slots });
  });

  // Server-side booking quote recalculation (never trust client totals)
  app.post('/api/bookings/validate-quote', rateLimit(40, 60_000), (req, res) => {
    const body = req.body || {};
    const services = Array.isArray(body.services) ? body.services : [];
    const settings = body.settings || {};
    if (services.length === 0 || services.length > 15) {
      return res.status(400).json({ error: 'Select between 1 and 15 services.' });
    }

    let totalDurationMins = 0;
    let totalBufferMins = 0;
    let totalPricePoisha = 0;
    for (const s of services) {
      const price = Math.max(0, Math.round(Number(s.pricePoisha || 0)));
      const promo =
        typeof s.promoPricePoisha === 'number' && s.promoPricePoisha > 0 && s.promoPricePoisha < price
          ? Math.round(s.promoPricePoisha)
          : price;
      const dur = Math.max(5, Math.round(Number(s.durationMins || 0)));
      const buf = Math.max(0, Math.round(Number(s.bufferMins ?? settings.defaultBufferMins ?? 0)));
      totalDurationMins += dur;
      totalBufferMins = Math.max(totalBufferMins, buf);
      totalPricePoisha += promo;
    }

    const depositRequiredPoisha = settings.depositRequired
      ? Math.round((totalPricePoisha * Number(settings.depositPercent || 0)) / 100)
      : 0;

    return res.json({
      totalDurationMins,
      bufferMins: totalBufferMins,
      totalPricePoisha,
      depositRequiredPoisha,
    });
  });

  // Protected POS server-side calculation & tender reconciliation
  app.post('/api/pos/calculate-totals', requireAuth, (req, res) => {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const discountPoisha = Math.max(0, Math.round(Number(body.discountPoisha || 0)));
    const payments = Array.isArray(body.payments) ? body.payments : [];

    if (items.length === 0) {
      return res.status(400).json({ error: 'Cart must contain at least one line item.' });
    }

    let subtotalPoisha = 0;
    const normalizedItems = items.map((item: any) => {
      const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
      const unitPricePoisha = Math.max(0, Math.round(Number(item.unitPricePoisha || 0)));
      const lineTotalPoisha = qty * unitPricePoisha;
      subtotalPoisha += lineTotalPoisha;
      return {
        ...item,
        quantity: qty,
        unitPricePoisha,
        lineTotalPoisha,
      };
    });

    const cappedDiscount = Math.min(subtotalPoisha, discountPoisha);
    const totalPoisha = Math.max(0, subtotalPoisha - cappedDiscount);
    let cashTenderedPoisha = 0;
    let nonCashTenderedPoisha = 0;
    for (const p of payments) {
      const amt = Math.max(0, Math.round(Number(p?.amountPoisha || 0)));
      if (p?.method === 'cash') cashTenderedPoisha += amt;
      else nonCashTenderedPoisha += amt;
    }
    const paidPoisha = cashTenderedPoisha + nonCashTenderedPoisha;
    const changePoisha = Math.max(0, paidPoisha - totalPoisha);
    const settledPoisha = Math.min(paidPoisha, totalPoisha);
    const netCashInflowPoisha = Math.max(0, cashTenderedPoisha - changePoisha);

    return res.json({
      items: normalizedItems,
      subtotalPoisha,
      discountPoisha: cappedDiscount,
      totalPoisha,
      paidPoisha,
      settledPoisha,
      netCashInflowPoisha,
      balanceDuePoisha: Math.max(0, totalPoisha - paidPoisha),
      changePoisha,
    });
  });

  // Protected Cash Reconciliation calculation
  app.post('/api/cash/reconcile', requireAuth, (req, res) => {
    const b = req.body || {};
    const opening = Math.max(0, Math.round(Number(b.openingCashPoisha || 0)));
    const sales = Math.max(0, Math.round(Number(b.cashSalesPoisha || 0)));
    const refunds = Math.max(0, Math.round(Number(b.cashRefundsPoisha || 0)));
    const expenses = Math.max(0, Math.round(Number(b.cashExpensesPoisha || 0)));
    const added = Math.max(0, Math.round(Number(b.cashAddedPoisha || 0)));
    const removed = Math.max(0, Math.round(Number(b.cashRemovedPoisha || 0)));
    const actual = Math.max(0, Math.round(Number(b.actualCountedPoisha || 0)));

    const expectedClosingPoisha = opening + sales + added - refunds - expenses - removed;
    const variancePoisha = actual - expectedClosingPoisha;

    return res.json({ expectedClosingPoisha, variancePoisha });
  });

  // Protected Safe CSV Export with UTF-8 BOM for Bengali + Formula Injection Protection
  app.post('/api/reports/export-csv', requireAuth, (req, res) => {
    const body = req.body || {};
    const headers = Array.isArray(body.headers) ? body.headers : [];
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const filename =
      typeof body.filename === 'string' && /^[a-zA-Z0-9_\-]+$/.test(body.filename)
        ? body.filename
        : 'friends-cut-report';

    const lines = [
      headers.map(sanitizeCsvCell).join(','),
      ...rows.map((r: unknown[]) => (Array.isArray(r) ? r.map(sanitizeCsvCell).join(',') : '')),
    ];
    const csvWithBom = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.send(csvWithBom);
  });

  // WhatsApp deep-link builder (manual link workflow)
  app.post('/api/whatsapp/link', rateLimit(40, 60_000), (req, res) => {
    const body = req.body || {};
    const rawPhone = String(body.phone || '').replace(/[^\d]/g, '');
    const normalizedPhone = rawPhone.startsWith('880')
      ? rawPhone
      : rawPhone.startsWith('0')
        ? `88${rawPhone}`
        : `880${rawPhone}`;
    const message = String(body.message || '').slice(0, 600);
    if (normalizedPhone.length < 10) {
      return res.status(400).json({ error: 'Valid Bangladesh mobile number required.' });
    }
    const url = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
    return res.json({ url, mode: 'manual_deeplink' });
  });

  // Protected Mail Configuration Status (never exposes credentials)
  app.get('/api/mail/status', requireAuth, (_req, res) => {
    const cfg = getSmtpConfig();
    return res.json({
      configured: cfg.configured,
      host: cfg.configured ? cfg.host : null,
      officialSender: cfg.officialSender || null,
    });
  });

  // Protected Automated Invoice Email Dispatch from Official Salon Email
  app.post('/api/invoices/send-email', requireAuth, rateLimit(30, 60_000), async (req, res) => {
    const body = req.body || {};
    const customerEmail = String(body.customerEmail || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail) || customerEmail.length > 160) {
      return res.status(400).json({ error: 'Valid customer email address required.' });
    }

    const invoiceNumber = String(body.invoiceNumber || '').trim();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!invoiceNumber || items.length === 0) {
      return res.status(400).json({ error: 'Invoice number and line items are required.' });
    }

    const salonName = String(body.salonName || "Friends Cut Salon & Gents Parlour").slice(0, 120);
    const salonNameBn = String(body.salonNameBn || '').slice(0, 120);
    const salonAddress = String(
      body.salonAddress || 'Block-F, Toiwoba Tower, House-04, Road Av-09, Sector-01, Aftabnagar, Dhaka 1212'
    ).slice(0, 300);
    const salonPhone = String(body.salonPhone || '+880 1626-514525').slice(0, 40);
    const replyToEmail = String(body.officialEmail || '').trim();
    const receiptFooter = String(
      body.receiptFooter || `Thank you for visiting ${salonName}.`
    ).slice(0, 300);
    const developerCredit = String(
      body.developerCredit || 'Designed & Developed by Mellow Studio'
    ).slice(0, 120);

    const cfg = getSmtpConfig(replyToEmail);
    if (!cfg.configured) {
      return res.json({
        sent: false,
        configured: false,
        reason: 'Official SMTP mail credentials (SMTP_USER, SMTP_PASS) are not configured on the server yet.',
      });
    }

    const customerName = String(body.customerName || 'Valued Guest').slice(0, 120);
    const customerPhone = String(body.customerPhone || '').slice(0, 40);
    const dateStr = String(body.dateStr || getDhakaTodayParts().dateStr).slice(0, 20);
    const subtotalPoisha = Math.max(0, Math.round(Number(body.subtotalPoisha || 0)));
    const discountPoisha = Math.max(0, Math.round(Number(body.discountPoisha || 0)));
    const totalPoisha = Math.max(0, Math.round(Number(body.totalPoisha || 0)));
    const paidPoisha = Math.max(0, Math.round(Number(body.paidPoisha || 0)));
    const paymentStatus = String(body.paymentStatus || 'paid').toUpperCase();
    const payments = Array.isArray(body.paymentMethodsSummary) ? body.paymentMethodsSummary : [];

    const itemRowsHtml = items
      .slice(0, 40)
      .map((item: any) => {
        const name = escapeHtml(item?.name || 'Service');
        const staffName = item?.staffName ? `<div style="font-size:11px;color:#64748b;">Barber: ${escapeHtml(item.staffName)}</div>` : '';
        const qty = Math.max(1, Math.round(Number(item?.quantity || 1)));
        const unit = formatBdtServer(Number(item?.unitPricePoisha || 0));
        const line = formatBdtServer(Number(item?.lineTotalPoisha || 0));
        return `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
              <strong>${name}</strong>${staffName}
            </td>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:center;">${qty}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:right;">${escapeHtml(unit)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0b1b3a;font-weight:600;text-align:right;">${escapeHtml(line)}</td>
          </tr>`;
      })
      .join('');

    const paymentRowsText = payments
      .map((p: any) => `${String(p?.method || 'cash').replace('_', ' ').toUpperCase()}: ${formatBdtServer(Number(p?.amountPoisha || 0))}${p?.reference ? ` (${String(p.reference)})` : ''}`)
      .join(', ');

    const html = `
      <!doctype html>
      <html>
        <body style="margin:0;padding:24px;background-color:#f4f7fc;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
          <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #dbeafe;border-radius:16px;overflow:hidden;">
            <div style="background:linear-gradient(135deg,#0b1b3a 0%,#132c5c 55%,#1d4ed8 100%);padding:24px 28px;color:#ffffff;">
              <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#bae6fd;font-weight:700;">Official Digital Invoice</div>
              <h1 style="margin:6px 0 2px;font-size:22px;font-weight:700;color:#ffffff;">${escapeHtml(salonName)}</h1>
              ${salonNameBn ? `<div style="font-size:13px;color:#dbeafe;">${escapeHtml(salonNameBn)}</div>` : ''}
              <div style="margin-top:8px;font-size:12px;color:#e0f2fe;">${escapeHtml(salonAddress)} · ${escapeHtml(salonPhone)}</div>
            </div>
            <div style="padding:24px 28px;">
              <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:13px;">
                <tr>
                  <td style="padding:4px 0;color:#64748b;">Invoice No:</td>
                  <td style="padding:4px 0;text-align:right;font-weight:700;color:#0b1b3a;">${escapeHtml(invoiceNumber)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;">Date (Asia/Dhaka):</td>
                  <td style="padding:4px 0;text-align:right;color:#0f172a;">${escapeHtml(dateStr)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;">Customer:</td>
                  <td style="padding:4px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(customerName)}${customerPhone ? ` (${escapeHtml(customerPhone)})` : ''}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;">Payment Status:</td>
                  <td style="padding:4px 0;text-align:right;font-weight:700;color:#047857;">${escapeHtml(paymentStatus)}</td>
                </tr>
              </table>

              <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th style="padding:10px 12px;text-align:left;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;">Item / Service</th>
                    <th style="padding:10px 12px;text-align:center;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;">Qty</th>
                    <th style="padding:10px 12px;text-align:right;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;">Rate</th>
                    <th style="padding:10px 12px;text-align:right;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;">Total</th>
                  </tr>
                </thead>
                <tbody>${itemRowsHtml}</tbody>
              </table>

              <div style="margin-top:16px;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
                  <span style="color:#64748b;">Subtotal:</span>
                  <strong style="float:right;color:#0f172a;">${escapeHtml(formatBdtServer(subtotalPoisha))}</strong>
                </div>
                ${discountPoisha > 0 ? `<div style="margin-bottom:6px;"><span style="color:#64748b;">Discount:</span><strong style="float:right;color:#b45309;">-${escapeHtml(formatBdtServer(discountPoisha))}</strong></div>` : ''}
                <div style="border-top:1px solid #cbd5e1;padding-top:8px;margin-top:8px;font-size:15px;">
                  <strong style="color:#0b1b3a;">Net Total:</strong>
                  <strong style="float:right;color:#1d4ed8;">${escapeHtml(formatBdtServer(totalPoisha))}</strong>
                </div>
                <div style="margin-top:6px;font-size:12px;color:#334155;">
                  Paid Amount: <strong>${escapeHtml(formatBdtServer(paidPoisha))}</strong>
                  ${paymentRowsText ? ` · ${escapeHtml(paymentRowsText)}` : ''}
                </div>
              </div>

              <p style="margin:20px 0 6px;font-size:12px;color:#475569;text-align:center;">${escapeHtml(receiptFooter)}</p>
              <p style="margin:0;font-size:11px;color:#94a3b8;text-align:center;">${escapeHtml(developerCredit)}</p>
            </div>
          </div>
        </body>
      </html>
    `;

    const text = [
      `${salonName} — Official Invoice ${invoiceNumber}`,
      `Date: ${dateStr} | Status: ${paymentStatus}`,
      `Customer: ${customerName}${customerPhone ? ` (${customerPhone})` : ''}`,
      '--- Items ---',
      ...items.slice(0, 40).map(
        (i: any) =>
          `• ${i?.name || 'Item'} x${Math.max(1, Math.round(Number(i?.quantity || 1)))} = ${formatBdtServer(Number(i?.lineTotalPoisha || 0))}`
      ),
      `Subtotal: ${formatBdtServer(subtotalPoisha)}`,
      ...(discountPoisha > 0 ? [`Discount: -${formatBdtServer(discountPoisha)}`] : []),
      `Net Total: ${formatBdtServer(totalPoisha)}`,
      `Paid: ${formatBdtServer(paidPoisha)}${paymentRowsText ? ` (${paymentRowsText})` : ''}`,
      '',
      receiptFooter,
      `${salonAddress} | ${salonPhone}`,
    ].join('\n');

    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.port === 465,
        auth: { user: cfg.user, pass: cfg.pass },
      });
      const fromHeader = `"${salonName.replace(/"/g, '')}" <${cfg.officialSender}>`;
      const info = await transporter.sendMail({
        from: fromHeader,
        replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(replyToEmail) ? replyToEmail : cfg.officialSender,
        to: customerEmail,
        subject: `Invoice ${invoiceNumber} — ${salonName}`,
        text,
        html,
      });
      return res.json({
        sent: true,
        configured: true,
        messageId: info.messageId,
        from: cfg.officialSender,
      });
    } catch (err) {
      return res.status(502).json({
        sent: false,
        configured: true,
        error: err instanceof Error ? err.message : 'SMTP delivery failed.',
      });
    }
  });

  // Protected Test Email Route for Studio Settings Verification
  app.post('/api/mail/test', requireAuth, rateLimit(10, 60_000), async (req, res) => {
    const to = String(req.body?.to || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) {
      return res.status(400).json({ error: 'Valid recipient email address required.' });
    }
    const cfg = getSmtpConfig();
    if (!cfg.configured) {
      return res.json({
        sent: false,
        configured: false,
        reason: 'Configure SMTP_USER and SMTP_PASS (e.g. Gmail App Password) in AI Studio Secrets.',
      });
    }
    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.port === 465,
        auth: { user: cfg.user, pass: cfg.pass },
      });
      const info = await transporter.sendMail({
        from: `"Friends Cut Salon & Gents Parlour" <${cfg.officialSender}>`,
        to,
        subject: 'Official Email Test — Friends Cut Salon & Gents Parlour',
        text: 'This confirms your official salon email is connected and ready to deliver POS invoice copies automatically.',
      });
      return res.json({ sent: true, configured: true, messageId: info.messageId, from: cfg.officialSender });
    } catch (err) {
      return res.status(502).json({
        sent: false,
        configured: true,
        error: err instanceof Error ? err.message : 'SMTP test email failed.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Friends Cut Salon server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
