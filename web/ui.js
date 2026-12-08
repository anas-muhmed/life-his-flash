import {logoMark, productName} from './zoe-brand.js';
import {
  createIcons, Activity, BedDouble, BookOpenText, ChevronDown, FileText, Folder, FolderOpen, FolderTree, ListTree, Plus, Building2, CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, ClipboardList,
  FolderPlus, FolderPen, NotebookTabs, NotebookPen, Eraser, CircleAlert, FileDown, FileSpreadsheet, FilePenLine, FilePlus2, RotateCcw, Lock, GitBranch, Layers, Save, MapPin, Lightbulb, Landmark, ChevronsUpDown, ChevronsDownUp, SearchX, X, KeySquare,
  FlaskConical, Footprints, HeartPulse, Info, LayoutDashboard, Link, ListOrdered, LogOut, Menu, Pill,
  Printer, Receipt, ReceiptText, Search, ShieldCheck, ShoppingCart, Stethoscope, UserCheck, UserPlus, Warehouse, Zap,
} from 'lucide';

const icons = {
  Activity, BedDouble, BookOpenText, ChevronDown, FileText, Folder, FolderOpen, FolderTree, ListTree, Plus, Building2, CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, ClipboardList,
  FolderPlus, FolderPen, NotebookTabs, NotebookPen, Eraser, CircleAlert, FileDown, FileSpreadsheet, FilePenLine, FilePlus2, RotateCcw, Lock, GitBranch, Layers, Save, MapPin, Lightbulb, Landmark, ChevronsUpDown, ChevronsDownUp, SearchX, X, KeySquare,
  FlaskConical, Footprints, HeartPulse, Info, LayoutDashboard, Link, ListOrdered, LogOut, Menu, Pill,
  Printer, Receipt, ReceiptText, Search, ShieldCheck, ShoppingCart, Stethoscope, UserCheck, UserPlus, Warehouse, Zap,
};

export const nav = [
  ['dashboard','Dashboard','layout-dashboard'], ['op','OP Management','user-plus'], ['ip','IP Management','bed-double'],
  ['workbench','Doctor Workbench','stethoscope'], ['nursing','Nursing','heart-pulse'], ['op-billing','OP Billing','receipt'],
  ['ip-billing','IP Billing','receipt-text'], ['pharmacy','Pharmacy','pill'], ['lab','Laboratory (LIS)','flask-conical'],
  ['purchase','Purchase','shopping-cart'], ['inventory','Inventory / Stores','warehouse'], ['accounts','Accounts','book-open-text'], ['admin','Administration','shield-check'],
  ['superadmin','Super Admin','key-square'],
];

export const opTabs = [
  ['OP Registration','user-plus'], ['OP Appointments','calendar-days'], ['Walk-In','footprints'],
  ['Doctor Availability','user-check'], ['Token Queue','list-ordered'],
];

const ent = { '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;' };
export const esc = value => String(value ?? '').replace(/[<>&"']/g, c => ent[c]);
export const ic = name => `<i data-lucide="${name}" class="size-4 shrink-0" aria-hidden="true"></i>`;

export function shortcutList(name, shortcuts) {
  return `<ul class="flex flex-wrap gap-x-4 gap-y-3" aria-label="${esc(name)}">
    ${shortcuts.map(({id,label,icon,href,action})=>{
      const tag=href?'a':'button';
      const attrs=href?`href="${esc(href)}"`:`type="button" data-action="${esc(action)}" data-shortcut="${esc(id)}"`;
      return `<li class="max-w-full">
        <${tag} ${attrs} class="flex h-full w-28 max-w-full flex-col items-center gap-2 rounded-lg px-1 py-2 text-center font-medium leading-tight text-slate-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">
          <span class="grid size-10 place-items-center text-brand [&_svg]:size-7">${ic(icon)}</span>
          <span>${esc(label)}</span>
        </${tag}>
      </li>`;
    }).join('')}
  </ul>`;
}
export const logo = () => `${logoMark()}<span class="min-w-0"><strong class="block truncate text-[14px]">${productName}</strong><span class="block text-[9px] font-semibold tracking-[.18em] text-slate-500">HOSPITAL OS</span></span>`;
export const inr = minor => minor == null ? '—' : new Intl.NumberFormat('en-IN',{ style:'currency', currency:'INR', maximumFractionDigits:minor % 100 ? 2 : 0, minimumFractionDigits:0 }).format(minor / 100);
export const drawIcons = () => createIcons({icons,attrs:{'stroke-width':1.9}});
export const cardHead = (title, caption, chip = '') => `<div class="card-heading"><div><h2 class="font-semibold">${esc(title)}</h2><p class="mt-1 text-[11.5px] text-slate-500">${esc(caption)}</p></div>${chip ? `<span class="badge whitespace-nowrap">${esc(chip)}</span>` : ''}</div>`;
export const pageHead = (title, caption, actions = '') => `<div class="section-heading"><div><h1 class="text-xl font-semibold">${esc(title)}</h1><p class="mt-1 text-slate-600">${esc(caption)}</p></div><div class="flex flex-wrap gap-2">${actions}</div></div>`;
export const btn = (text, options = {}) => `<button type="${options.submit ? 'submit' : 'button'}" class="btn ${options.primary ? 'btn-primary' : ''}" ${options.action ? `data-action="${options.action}"` : ''} ${options.disabled ? 'disabled' : ''}>${options.icon ? ic(options.icon) : ''}${esc(text)}</button>`;
export const initials = name => name.split(/\s+/).filter(Boolean).slice(-2).map(word => word[0]).join('').toUpperCase();

export function table(headers, rows, rowAction) {
  return `<div class="overflow-x-auto"><table class="w-full"><thead class="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600"><tr>${headers.map(header => `<th scope="col" class="table-cell">${esc(header)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((row,index) => `<tr>${row.map(cell => `<td class="table-cell">${esc(cell)}</td>`).join('')}${rowAction ? '<td class="table-cell">' + rowAction(index) + '</td>' : ''}</tr>`).join('') : `<tr><td class="table-cell text-slate-500" colspan="${headers.length}">No records found</td></tr>`}</tbody></table></div>`;
}
