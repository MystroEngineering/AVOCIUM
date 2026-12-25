import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { invoiceTotals, lineAmount } from './office.js';
import { amountInWords } from './words.js';
import { courtFrench } from './courts.js';
import { formatDate } from './i18n.js';

// Note d'honoraires imprimable, en arabe ou en français, quelle que soit la langue de l'interface.
const words = {
  fr: { title: 'Note d’honoraires et de frais', number: 'N°', date: 'Date', due: 'Échéance', client: 'Client', matter: 'Dossier', item: 'Désignation', qty: 'Qté', price: 'Prix unitaire', total: 'Montant', sub: 'Total hors taxe', tax: 'TVA', all: 'Total TTC', paid: 'Déjà réglé', rest: 'Reste à payer', sum: 'Arrêtée la présente note à la somme de :', draft: 'BROUILLON', cancelled: 'ANNULÉE', sign: 'Cachet et signature', phone: 'Tél.', bar: 'Barreau de', unit: 'DH', fee: 'Honoraires', cost: 'Frais' },
  ar: { title: 'بيان الأتعاب والمصاريف', number: 'رقم', date: 'التاريخ', due: 'تاريخ الاستحقاق', client: 'الموكل', matter: 'الملف', item: 'البيان', qty: 'الكمية', price: 'سعر الوحدة', total: 'المبلغ', sub: 'المجموع دون الضريبة', tax: 'الضريبة على القيمة المضافة', all: 'المجموع مع الضريبة', paid: 'المسدد', rest: 'الباقي', sum: 'حُصر هذا البيان في مبلغ:', draft: 'مسودة', cancelled: 'ملغاة', sign: 'الخاتم والتوقيع', phone: 'الهاتف', bar: 'هيئة المحامين بـ', unit: 'درهم', fee: 'أتعاب', cost: 'مصاريف' },
};

export default function NotePrint({ invoice, data, firm = {}, onClose }) {
  const [lang, setLang] = useState('ar');
  const w = words[lang];
  const amount = value => Number(value || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + w.unit;
  const dossier = data.dossiers.find(row => row.id === invoice.dossier), client = data.clients.find(row => row.nom === invoice.client);
  const totals = invoice.lines ? invoiceTotals(invoice.lines, invoice.tva) : { subtotal: invoice.montant, tax: 0, total: invoice.montant };
  const mark = invoice.invoiceStatus === 'مسودة' ? w.draft : invoice.invoiceStatus === 'ملغاة' ? w.cancelled : '';
  const court = lang === 'fr' ? courtFrench.get(dossier?.tribunal) || dossier?.tribunal : dossier?.tribunal;
  const lines = invoice.lines?.length ? invoice.lines : [{ id: 0, objet: dossier?.objet || '', category: 'أتعاب', quantity: 1, price: invoice.montant }];
  const paid = Number(invoice.paye || 0);
  return <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <article className="modal office-preview note" role="dialog" aria-modal="true" aria-label={w.title}>
      <div className="office-actions note-tools">
        <div className="segmented" role="group" aria-label="لغة البيان">
          <button type="button" className="outline" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
          <button type="button" className="outline" aria-pressed={lang === 'fr'} onClick={() => setLang('fr')} lang="fr">Français</button>
        </div>
        <button type="button" className="primary" onClick={() => window.print()}><Printer size={16}/> طباعة / PDF</button>
        <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}><X size={18}/></button>
      </div>
      {!firm.nom && <p className="form-note note-hint">أضف اسم المكتب وعنوانه ومعرفاته الضريبية من الإعدادات › المكتب لتظهر في رأس البيان.</p>}
      <div className="note-page" lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <header>
          <div><strong dir="auto">{firm.nom || '—'}</strong>{firm.barreau && <p>{w.bar} {firm.barreau}</p>}{firm.adresse && <p dir="auto">{firm.adresse}</p>}
            <p>{[firm.telephone && w.phone + ' ' + firm.telephone, firm.email].filter(Boolean).join(' · ')}</p></div>
          <div><h2>{w.title}</h2><p>{w.number} <bdi>{invoice.numero || invoice.id}</bdi></p><p>{w.date} : <bdi>{formatDate(invoice.date)}</bdi></p>
            {invoice.echeance && <p>{w.due} : <bdi>{formatDate(invoice.echeance)}</bdi></p>}{mark && <b className="note-mark">{mark}</b>}</div>
        </header>
        <p><b>{w.client} :</b> <bdi>{invoice.client}</bdi>{client?.ice && <> · ICE <bdi>{client.ice}</bdi></>}{client?.adresse && <><br/><span dir="auto">{client.adresse}</span></>}</p>
        {dossier && <p><b>{w.matter} :</b> <bdi>{[dossier.reference || dossier.code || dossier.id, dossier.objet, court].filter(Boolean).join(' — ')}</bdi></p>}
        <table><thead><tr><th>{w.item}</th><th>{w.qty}</th><th>{w.price}</th><th>{w.total}</th></tr></thead><tbody>
          {lines.map(line => <tr key={line.id}><td dir="auto">{line.objet} <small>({line.category === 'مصاريف' ? w.cost : w.fee})</small></td><td>{line.quantity}</td><td><bdi>{amount(line.price)}</bdi></td><td><bdi>{amount(lineAmount(line))}</bdi></td></tr>)}
        </tbody></table>
        <dl>{[[w.sub, totals.subtotal], [`${w.tax} (${Number(invoice.tva || 0)} %)`, totals.tax], [w.all, totals.total], ...(paid ? [[w.paid, paid], [w.rest, invoice.montant - paid]] : [])]
          .map(([name, value]) => <div key={name}><dt>{name}</dt><dd><bdi>{amount(value)}</bdi></dd></div>)}</dl>
        <p className="note-words">{w.sum} <b>{amountInWords(totals.total, lang)}</b></p>
        {invoice.notes && <p dir="auto">{invoice.notes}</p>}
        <footer><p>{w.sign}</p><small>{[firm.ice && 'ICE ' + firm.ice, firm.identifiantFiscal && 'IF ' + firm.identifiantFiscal, firm.patente && 'TP ' + firm.patente, firm.rib && 'RIB ' + firm.rib].filter(Boolean).join(' · ')}</small></footer>
      </div>
    </article>
  </div>;
}
