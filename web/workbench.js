import { btn, shortcutList } from './ui.js';

const shortcuts = [
  { id:'vitals', label:'Vital Signs Capture', icon:'activity' },
  { id:'op-consultation', label:'OP Consultation', icon:'stethoscope' },
  { id:'ip-consultation', label:'IP Consultation', icon:'bed-double' },
];

export function workbenchView() {
  return `<h1 class="mb-5 text-xl font-semibold">Doctor Workbench</h1>
    ${shortcutList('Clinical workspaces',shortcuts.map(item=>({...item,action:'workbench-preview'})))}`;
}

export function workbenchPreview(id) {
  const shortcut=shortcuts.find(item=>item.id===id);
  if (!shortcut) return null;
  return `<div class="p-5">
    <h2 id="dialog-title" class="text-lg font-semibold">${shortcut.label}</h2>
    <p class="mt-2 text-slate-600">This clinical workspace is pending.</p>
    <div class="mt-4 flex justify-end">${btn('Close',{action:'close-dialog'})}</div>
  </div>`;
}
