import { btn, ic } from './ui.js';

const shortcuts = [
  { id:'vitals', label:'Vital Signs Capture', icon:'activity' },
  { id:'op-consultation', label:'OP Consultation', icon:'stethoscope' },
  { id:'ip-consultation', label:'IP Consultation', icon:'bed-double' },
];

export function workbenchView() {
  return `<h1 class="mb-5 text-xl font-semibold">Doctor Workbench</h1>
    <ul class="flex flex-wrap gap-x-4 gap-y-3" aria-label="Clinical workspaces">
      ${shortcuts.map(({id,label,icon}) => `<li class="max-w-full">
        <button type="button" data-action="workbench-preview" data-shortcut="${id}"
          class="flex h-full w-28 max-w-full flex-col items-center gap-2 rounded-lg px-1 py-2 text-center font-medium leading-tight text-slate-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">
          <span class="grid size-10 place-items-center text-brand [&_svg]:size-7">${ic(icon)}</span>
          <span>${label}</span>
        </button>
      </li>`).join('')}
    </ul>`;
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
