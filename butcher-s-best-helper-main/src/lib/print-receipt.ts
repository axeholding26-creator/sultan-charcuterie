/**
 * Moteur d'impression thermique — HTML adaptatif
 *
 * PRINCIPE FONDAMENTAL :
 *   On ne fixe PAS la largeur en mm dans @page { size }.
 *   Le pilote Windows connaît la largeur réelle du papier.
 *   On laisse le navigateur remplir 100 % de la zone imprimable.
 *   → aucune coupure possible, ni à gauche, ni à droite.
 *
 * LOGO :
 *   Converti en base64 avant impression pour être embarqué dans le blob.
 *   → fonctionne même hors connexion, même dans une fenêtre blob://.
 */

import { formatXAF } from "@/lib/format";

export type ReceiptShop = {
  shop_name: string;
  phone?: string | null;
  whatsapp?: string | null;
  address?: string | null;
};

export type ReceiptItem = {
  name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
};

export type ReceiptPayment = { label: string; amount: number };

export type ReceiptData = {
  shop: ReceiptShop;
  saleId: string;
  createdAt: Date;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  pointsUsed: number;
  pointsEarned: number;
  total: number;
  paymentLabel: string;
  /** Détail des paiements (mixte ou simple) */
  payments?: ReceiptPayment[];
  customerName?: string | null;
  cashier?: string | null;
  cashierEmail?: string | null;
  /** Monnaie à rendre = sum(payments) − total */
  change?: number;
  /** Ancien champ cash — conservé pour compatibilité réimpression */
  cashReceived?: number;
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" :
    c === '"' ? "&quot;" : "&#39;",
  );
}

function fmt(n: number): string {
  /* Supprime les espaces insécables de la locale fr-FR */
  return formatXAF(n).replace(/ | /g, " ");
}

/* ── Récupère le logo en base64 pour l'embarquer dans le blob ── */
let logoCache: Promise<string | null> | null = null;

function fetchLogoDataUrl(): Promise<string | null> {
  // Chargé une seule fois (116 Ko) au lieu d'être relu à chaque ticket
  logoCache ??= loadLogoDataUrl().then((v) => { if (!v) logoCache = null; return v; });
  return logoCache;
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logosultan.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function buildReceiptHtml(d: ReceiptData, copyLabel?: string, logoDataUrl?: string | null): string {
  const date     = d.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  const ref      = d.saleId.slice(0, 8).toUpperCase();
  const shopName = (d.shop.shop_name || "Sultan Charcuterie")
    .replace(/boucherie delba/gi, "Sultan Charcuterie");

  const itemsHtml = d.items.map((i) => `
    <div class="item">
      <div class="lr">
        <span class="item-name">${esc(i.name)}</span>
        <span class="item-amt">${esc(fmt(i.subtotal))}</span>
      </div>
      <div class="detail">${i.quantity} ${esc(i.unit)} &times; ${esc(fmt(i.unit_price))}</div>
    </div>`).join("");

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>Ticket ${esc(ref)}</title>
<style>
  @page {
    margin: 4mm 3mm;
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }
  html, body {
    background: #fff;
    color: #000;
    width: 100%;
  }
  body {
    font-family: "Courier New", Courier, monospace;
    font-size: 8.5pt;
    font-weight: 700;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* ── Utilitaires ─────────────────────────── */
  .dash   { border: none; border-top: 1px dashed #000; margin: 3px 0; }
  .solid  { border: none; border-top: 2px solid  #000; margin: 3px 0; }

  .lr {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 4px;
    padding: 2px 0;
  }
  .lr .l {
    flex: 1;
    overflow-wrap: break-word;
    word-break: break-word;
    min-width: 0;
    font-weight: 700;
  }
  .lr .r {
    white-space: nowrap;
    text-align: right;
    font-weight: 900;
  }

  /* ── Logo ────────────────────────────────── */
  .logo-wrap {
    text-align: center;
    padding: 2px 0 6px;
  }
  .logo {
    width: 94%;
    max-height: 32mm;
    object-fit: contain;
    display: inline-block;
    /* Logo fond transparent + texte doré :
       grayscale(1) = tout en niveaux de gris
       contrast(5)  = pousse les gris vers le noir pur
       brightness(.5) = assombrit → noir très dense sur papier blanc */
    filter: grayscale(1) contrast(5) brightness(0.5);
    -webkit-filter: grayscale(1) contrast(5) brightness(0.5);
  }

  /* ── Espèces / Monnaie rendue ───────────── */
  .cash-detail .lr .l { font-size: 8pt; font-weight: 700; }
  .cash-detail .lr .r { font-size: 8pt; font-weight: 900; }
  .payment-section { margin: 2px 0; }
  .rendu-box {
    text-align: center;
    font-size: 15pt;
    font-weight: 900;
    letter-spacing: 2px;
    text-transform: uppercase;
    border: 3px double #000;
    padding: 5px 0 4px;
    margin: 5px 0 3px;
    line-height: 1.2;
  }
  .rendu-box.zero {
    font-size: 14pt;
    letter-spacing: 1.5px;
  }
  .rendu-label {
    font-size: 7pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1px;
    text-align: center;
    color: #333;
    margin-bottom: 1px;
  }
  .payment-digital { text-align: center; }
  .payment-digital .rendu-box { border-style: solid; }
  .payment-note {
    font-size: 7pt;
    font-weight: 700;
    color: #555;
    text-align: center;
    margin-top: 2px;
    font-style: italic;
  }

  /* ── Étiquette copie ─────────────────────── */
  .copy-label {
    text-align: center;
    font-size: 8pt;
    font-weight: 900;
    letter-spacing: 3px;
    text-transform: uppercase;
    border-top: 2px solid #000;
    border-bottom: 2px solid #000;
    padding: 2px 0;
    margin-bottom: 4px;
  }

  /* ── En-tête boutique ────────────────────── */
  .header {
    text-align: center;
    padding: 2px 0 3px;
  }
  .shop-frame {
    border-top: 2.5px solid #000;
    border-bottom: 2.5px solid #000;
    padding: 3px 0;
    margin: 2px 0;
  }
  .shop-name {
    font-size: 12pt;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    line-height: 1.2;
  }
  .shop-info {
    font-size: 7.5pt;
    font-weight: 700;
    margin-top: 2px;
  }

  /* ── Méta transaction ────────────────────── */
  .meta { font-size: 8pt; }
  .meta .lr .l { font-weight: 700; }
  .meta .lr .r { font-weight: 900; }

  /* ── En-tête colonnes articles ───────────── */
  .items-hd {
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }

  /* ── Articles ────────────────────────────── */
  .item { margin: 3px 0; }
  .item .lr { align-items: flex-start; }
  .item-name {
    font-weight: 900;
    font-size: 8.5pt;
    overflow-wrap: break-word;
    word-break: break-word;
    flex: 1;
    min-width: 0;
  }
  .item-amt {
    font-weight: 900;
    font-size: 8.5pt;
    white-space: nowrap;
    text-align: right;
  }
  .detail {
    font-size: 7pt;
    font-weight: 700;
    color: #333;
    padding-left: 2px;
  }

  /* ── Totaux secondaires ──────────────────── */
  .totals .lr .l { font-size: 8pt; font-weight: 700; }
  .totals .lr .r { font-size: 8pt; font-weight: 900; }

  /* ── TOTAL principal ─────────────────────── */
  .total-main {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 5px 0;
  }
  .total-main .tl {
    font-size: 12pt;
    font-weight: 900;
    letter-spacing: 1.5px;
  }
  .total-main .tv {
    font-size: 12pt;
    font-weight: 900;
    white-space: nowrap;
  }

  /* ── Pied de ticket ──────────────────────── */
  .footer {
    text-align: center;
    padding: 3px 0 2px;
  }
  .footer .merci {
    font-weight: 900;
    font-size: 9.5pt;
    letter-spacing: 0.3px;
  }
  .footer .sub {
    font-size: 8pt;
    font-weight: 700;
    color: #222;
    margin-top: 2px;
  }

  /* ── Aperçu écran uniquement ─────────────── */
  @media screen {
    body {
      width: 58mm;
      margin: 24px auto;
      padding: 6px;
      border: 1px solid #ccc;
      box-shadow: 0 4px 20px rgba(0,0,0,.12);
    }
  }
</style>
</head>
<body>

${copyLabel ? `<div class="copy-label">${esc(copyLabel)}</div>` : ""}

${logoDataUrl ? `<div class="logo-wrap"><img src="${logoDataUrl}" class="logo" alt=""/></div>` : ""}

<div class="header">
  <div class="shop-frame">
    <div class="shop-name">${esc(shopName)}</div>
  </div>
  ${d.shop.address  ? `<div class="shop-info">${esc(d.shop.address)}</div>`           : ""}
  ${d.shop.phone    ? `<div class="shop-info">Tel : ${esc(d.shop.phone)}</div>`        : ""}
  ${d.shop.whatsapp ? `<div class="shop-info">WA&nbsp; : ${esc(d.shop.whatsapp)}</div>` : ""}
</div>

<hr class="solid"/>

<div class="meta">
  <div class="lr"><span class="l">Ticket N&deg;</span><span class="r">${esc(ref)}</span></div>
  <div class="lr"><span class="l">Date</span><span class="r">${esc(date)}</span></div>
  <div class="lr"><span class="l">Paiement</span><span class="r" style="font-weight:900">${d.payments && d.payments.length > 1 ? "MIXTE" : esc(d.paymentLabel)}</span></div>
  ${d.customerName  ? `<div class="lr"><span class="l">Client</span><span class="r">${esc(d.customerName)}</span></div>`         : ""}
  ${d.cashier       ? `<div class="lr"><span class="l">Caissier</span><span class="r">${esc(d.cashier)}</span></div>`             : ""}
</div>

<hr class="dash"/>

<div class="items-hd"><span>Article</span><span>Montant</span></div>

<hr class="dash"/>

${itemsHtml}

<hr class="dash"/>

<div class="totals">
  <div class="lr"><span class="l">Sous-total</span><span class="r">${esc(fmt(d.subtotal))}</span></div>
  ${d.discount > 0   ? `<div class="lr"><span class="l">Remise</span><span class="r">- ${esc(fmt(d.discount))}</span></div>`             : ""}
  ${d.pointsUsed > 0 ? `<div class="lr"><span class="l">Points utilis&eacute;s</span><span class="r">${d.pointsUsed} pts</span></div>` : ""}
</div>

<hr class="solid"/>

<div class="total-main">
  <span class="tl">TOTAL</span>
  <span class="tv">${esc(fmt(d.total))}</span>
</div>

<hr class="solid"/>

<div class="totals">
  ${d.pointsEarned > 0 ? `<div class="lr"><span class="l">Points gagn&eacute;s</span><span class="r">+${d.pointsEarned} pts</span></div>` : ""}
</div>

<hr class="solid"/>

<!-- Section Paiement détaillé -->
<div class="payment-section">
  ${d.payments && d.payments.length > 0 ? `
    <div class="cash-detail">
      ${d.payments.map((p) => `<div class="lr"><span class="l">${esc(p.label)}</span><span class="r">${esc(fmt(p.amount))}</span></div>`).join("")}
      ${d.payments.length > 1 ? `
        <div class="dash"></div>
        <div class="lr"><span class="l" style="font-size:7.5pt">Total re&ccedil;u</span><span class="r">${esc(fmt(d.payments.reduce((s, p) => s + p.amount, 0)))}</span></div>
      ` : ""}
      ${(d.change ?? 0) > 0 ? `
        <div class="rendu-label">Monnaie &agrave; rendre</div>
        <div class="rendu-box">${esc(fmt(d.change!))}</div>
      ` : `
        <div class="rendu-label">Reste &agrave; rembourser</div>
        <div class="rendu-box zero">0 XAF</div>
      `}
    </div>
  ` : d.cashReceived && d.cashReceived > 0 ? `
    <div class="cash-detail">
      <div class="lr"><span class="l">Esp&egrave;ces remises</span><span class="r">${esc(fmt(d.cashReceived))}</span></div>
      <div class="rendu-label">Monnaie &agrave; rendre</div>
      <div class="rendu-box">${esc(fmt(d.change ?? 0))}</div>
    </div>
  ` : `
    <div class="payment-digital">
      <div class="rendu-label">Reste &agrave; rembourser</div>
      <div class="rendu-box zero">0 XAF</div>
      <div class="payment-note">Paiement exact &mdash; Aucune monnaie &agrave; rendre</div>
    </div>
  `}
</div>

<hr class="dash"/>

<div class="footer">
  <div class="merci">Merci de votre confiance&nbsp;!</div>
  <div class="sub">A bient&ocirc;t chez ${esc(shopName)}</div>
</div>

</body>
</html>`;
}

/* ── Ticket Z — Clôture de caisse ───────────────────────────────── */

export type ZReportData = {
  shop: ReceiptShop;
  date: Date;
  cashier?: string | null;
  count: number;
  total: number;
  rows: { label: string; count: number; total: number; isHeader?: boolean }[];
};

export function buildZReportHtml(d: ZReportData, logoDataUrl?: string | null): string {
  const date = d.date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  const shopName = (d.shop.shop_name || "Sultan Charcuterie")
    .replace(/boucherie delba/gi, "Sultan Charcuterie");

  const rowsHtml = d.rows.map((r) => r.isHeader
    ? `<div class="section-hd">${esc(r.label)}</div>`
    : `<div class="lr">
      <span class="l">${esc(r.label)}</span>
      <span class="cnt">${r.count}&nbsp;vte${r.count > 1 ? "s" : ""}</span>
      <span class="r">${esc(fmt(r.total))}</span>
    </div>`).join("");

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>Cloture de caisse</title>
<style>
  @page { margin: 4mm 3mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; width: 100%; }
  body {
    font-family: "Courier New", Courier, monospace;
    font-size: 8pt; line-height: 1.4;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .dash  { border: none; border-top: 1px dashed #000; margin: 3px 0; }
  .solid { border: none; border-top: 1.5px solid #000; margin: 3px 0; }
  .double { border: none; border-top: 3px double #000; margin: 4px 0; }
  .lr { display: flex; justify-content: space-between; align-items: baseline; gap: 3px; padding: 2px 0; }
  .lr .l   { flex: 1; min-width: 0; overflow-wrap: break-word; }
  .lr .cnt { white-space: nowrap; text-align: center; font-size: 6.5pt; color: #555; width: 36px; }
  .lr .r   { white-space: nowrap; text-align: right; font-weight: 700; }
  .logo-wrap { text-align: center; padding: 2px 0 6px; }
  .logo { width: 94%; max-height: 32mm; object-fit: contain; display: inline-block; filter: grayscale(1) contrast(5) brightness(0.5); -webkit-filter: grayscale(1) contrast(5) brightness(0.5); }
  .header { text-align: center; padding: 2px 0 3px; }
  .shop-frame { border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 3px 0; margin: 2px 0; }
  .shop-name { font-size: 11pt; font-weight: 900; text-transform: uppercase; letter-spacing: 0.8px; }
  .z-title {
    text-align: center; font-size: 9pt; font-weight: 900;
    letter-spacing: 2px; text-transform: uppercase;
    border-top: 1.5px solid #000; border-bottom: 1.5px solid #000;
    padding: 3px 0; margin: 3px 0;
  }
  .meta { font-size: 7.5pt; }
  .meta .lr .l { color: #555; }
  .meta .lr .r { font-weight: 700; }
  .total-main { display: flex; justify-content: space-between; align-items: baseline; padding: 5px 0; }
  .total-main .tl { font-size: 10pt; font-weight: 900; letter-spacing: 1px; }
  .total-main .tv { font-size: 10pt; font-weight: 900; white-space: nowrap; }
  .stamp {
    text-align: center; font-size: 8pt; font-weight: 900;
    letter-spacing: 3px; text-transform: uppercase;
    border: 2px solid #000; padding: 4px 0; margin: 5px 0 3px;
  }
  .footer { text-align: center; font-size: 7pt; color: #444; padding: 2px 0; }
  .section-hd { font-weight: 900; font-size: 7pt; text-transform: uppercase; letter-spacing: 1.5px; padding: 4px 0 1px; border-top: 1px dashed #000; margin-top: 3px; }
  @media screen {
    body { width: 58mm; margin: 24px auto; padding: 6px; border: 1px solid #ccc; box-shadow: 0 4px 20px rgba(0,0,0,.12); }
  }
</style>
</head>
<body>

${logoDataUrl ? `<div class="logo-wrap"><img src="${logoDataUrl}" class="logo" alt=""/></div>` : ""}

<div class="header">
  <div class="shop-frame"><div class="shop-name">${esc(shopName)}</div></div>
</div>

<div class="z-title">Cl&ocirc;ture de caisse</div>

<div class="meta">
  <div class="lr"><span class="l">Date</span><span class="r">${esc(date)}</span></div>
  ${d.cashier ? `<div class="lr"><span class="l">Caissier</span><span class="r">${esc(d.cashier)}</span></div>` : ""}
  <div class="lr"><span class="l">Transactions</span><span class="r">${d.count}</span></div>
</div>

<hr class="dash"/>

${rowsHtml || `<div style="text-align:center;font-size:7.5pt;color:#555;padding:4px 0">Aucune vente enregistr&eacute;e</div>`}

<hr class="double"/>

<div class="total-main">
  <span class="tl">TOTAL SESSION</span>
  <span class="tv">${esc(fmt(d.total))}</span>
</div>

<hr class="double"/>

<div class="stamp">Session cl&ocirc;tur&eacute;e</div>

<div class="footer">Ticket g&eacute;n&eacute;r&eacute; le ${esc(date)}</div>

</body>
</html>`;
}

export async function printZReport(data: ZReportData): Promise<void> {
  const logo = await fetchLogoDataUrl();
  await printHtml(buildZReportHtml(data, logo));
}

/* ── Impression ──────────────────────────────────────────────────── */
/*
 * Impression via un cadre (iframe) invisible plutôt qu'une fenêtre pop-up :
 *  - pas de blocage par le bloqueur de pop-ups (le 2ᵉ ticket et les impressions
 *    lancées après un appel réseau étaient régulièrement bloqués) ;
 *  - impression déclenchée uniquement quand le document ET ses images sont chargés
 *    (fini les tickets blancs) ;
 *  - file d'attente : un ticket à la fois, le suivant part quand le précédent est terminé ;
 *  - la promesse se résout après l'impression → la clôture peut attendre avant de déconnecter.
 */

let printQueue: Promise<void> = Promise.resolve();

export function printHtml(html: string): Promise<void> {
  const job = printQueue.then(() => printInFrame(html)).catch((e) => {
    console.error("[Impression]", e);
    printInPopup(html); // dernier recours
  });
  printQueue = job;
  return job;
}

function printInFrame(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      // Laisser le spouleur récupérer le document avant de retirer le cadre
      setTimeout(() => frame.remove(), 1000);
      resolve();
    };

    frame.onload = async () => {
      const win = frame.contentWindow;
      const doc = frame.contentDocument;
      if (!win || !doc) { frame.remove(); reject(new Error("Cadre d'impression indisponible")); return; }
      try {
        await Promise.all(Array.from(doc.images).map((img) =>
          img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = img.onerror = () => r(); })));
        await doc.fonts?.ready;
      } catch { /* on imprime quand même */ }
      win.onafterprint = finish;
      try {
        win.focus();
        win.print(); // bloquant sous Chrome/Edge jusqu'à la fermeture de la boîte d'impression
      } catch (e) { frame.remove(); reject(e); return; }
      // Sécurité si afterprint n'est pas émis (impression silencieuse / kiosque)
      setTimeout(finish, 1500);
    };

    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

function printInPopup(html: string): void {
  const win = window.open("", "_blank", "width=420,height=640");
  if (!win) {
    alert("Impossible d'imprimer : autorisez les pop-ups pour ce site dans votre navigateur.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.onafterprint = () => win.close();
  win.onload = () => { win.focus(); win.print(); };
}

export async function printReceipt(data: ReceiptData): Promise<void> {
  const logo = await fetchLogoDataUrl();
  await printHtml(buildReceiptHtml(data, "CLIENT", logo));
}

export async function printReceiptDual(data: ReceiptData): Promise<void> {
  const logo = await fetchLogoDataUrl();
  // Les deux exemplaires passent par la file : le ticket caissière part après le ticket client
  const client = printHtml(buildReceiptHtml(data, "CLIENT", logo));
  const caisse = printHtml(buildReceiptHtml(data, "CAISSIERE", logo));
  await Promise.all([client, caisse]);
}
