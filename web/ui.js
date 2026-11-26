import {
  createIcons, Activity, BedDouble, BookOpenText, ChevronDown, FileText, Folder, FolderOpen, FolderTree, ListTree, Plus, Building2, CalendarDays, Check, ChevronRight, CircleHelp, ClipboardList,
  FolderPlus, FolderPen, NotebookTabs, NotebookPen, Eraser, CircleAlert, FileDown, FileSpreadsheet, FilePenLine, FilePlus2, RotateCcw, Lock, GitBranch, Layers, Save, MapPin, Lightbulb, Landmark, ChevronsUpDown, ChevronsDownUp, SearchX, X, KeySquare,
  FlaskConical, Footprints, HeartPulse, Info, LayoutDashboard, Link, ListOrdered, LogOut, Menu, Pill,
  Printer, Receipt, ReceiptText, Search, ShieldCheck, ShoppingCart, Stethoscope, UserCheck, UserPlus, Warehouse, Zap,
} from 'lucide';

const icons = {
  Activity, BedDouble, BookOpenText, ChevronDown, FileText, Folder, FolderOpen, FolderTree, ListTree, Plus, Building2, CalendarDays, Check, ChevronRight, CircleHelp, ClipboardList,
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
export const logo = () => `<span class="logo-mark">${ic('activity')}</span><span class="min-w-0"><strong class="block truncate text-[13px]">LIFE HIS Flash</strong><span class="block text-[9px] font-semibold tracking-[.18em] text-slate-500">HOSPITAL OS</span></span>`;
export const inr = minor => minor == null ? '—' : new Intl.NumberFormat('en-IN',{ style:'currency', currency:'INR', maximumFractionDigits:minor % 100 ? 2 : 0, minimumFractionDigits:0 }).format(minor / 100);
export const drawIcons = () => createIcons({icons,attrs:{'stroke-width':1.9}});
export const cardHead = (title, caption, chip = '') => `<div class="card-heading"><div><h2 class="font-semibold">${esc(title)}</h2><p class="mt-1 text-[11.5px] text-slate-500">${esc(caption)}</p></div>${chip ? `<span class="badge whitespace-nowrap">${esc(chip)}</span>` : ''}</div>`;
export const pageHead = (title, caption, actions = '') => `<div class="section-heading"><div><h1 class="text-xl font-semibold">${esc(title)}</h1><p class="mt-1 text-slate-600">${esc(caption)}</p></div><div class="flex flex-wrap gap-2">${actions}</div></div>`;
export const btn = (text, options = {}) => `<button type="${options.submit ? 'submit' : 'button'}" class="btn ${options.primary ? 'btn-primary' : ''}" ${options.action ? `data-action="${options.action}"` : ''} ${options.disabled ? 'disabled' : ''}>${options.icon ? ic(options.icon) : ''}${esc(text)}</button>`;
export const initials = name => name.split(/\s+/).filter(Boolean).slice(-2).map(word => word[0]).join('').toUpperCase();

export function table(headers, rows, rowAction) {
  return `<div class="overflow-x-auto"><table class="w-full"><thead class="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600"><tr>${headers.map(header => `<th scope="col" class="table-cell">${esc(header)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((row,index) => `<tr>${row.map(cell => `<td class="table-cell">${esc(cell)}</td>`).join('')}${rowAction ? '<td class="table-cell">' + rowAction(index) + '</td>' : ''}</tr>`).join('') : `<tr><td class="table-cell text-slate-500" colspan="${headers.length}">No records found</td></tr>`}</tbody></table></div>`;
}
