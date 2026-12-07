import { btn, cardHead, esc, ic, initials, logo, nav, pageHead, table } from './ui.js';
import { estimate, feeRows, queueView } from './registration.js';

export function signInView(error, pending) {
  return `<main class="grid min-h-screen place-items-center bg-slate-100 px-5">
    <div class="card w-full max-w-sm p-6">
      <div class="mb-6 flex items-center gap-2.5">${logo()}</div>
      <h1 class="text-xl font-semibold">Staff sign-in</h1>
      <p class="mb-4 mt-1 text-slate-600">Synthetic LIFE HIS workspace</p>
      <form id="sign-in-form" class="space-y-4">
        <label class="block"><span class="label">Staff username or email</span><input class="input" name="login" type="text" autocapitalize="none" spellcheck="false" autocomplete="username" required></label>
        <label class="block"><span class="label">Password</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        ${error ? `<p class="alert" role="alert">${esc(error)}</p>` : ''}
        <div class="[&_button]:w-full">${btn(pending ? 'Signing in…' : 'Sign in',{primary:true,submit:true,disabled:pending})}</div>
      </form>
      <a href="/superadmin" class="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">Company operator sign-in</a>
    </div>
  </main>`;
}

const navLabels={dashboard:'Modules',purchase:'Supply chain',accounts:'Finance',admin:'System & admin'};

export function shell(state, body, can) {
  const section = nav.find(row => row[0] === state.route)?.[1] ?? 'Dashboard';
  const collapsed=state.collapsed;
  const registration=can('op.registration.create');
  return `<div class="flex h-dvh min-h-0">
    <aside class="flex shrink-0 flex-col border-r border-slate-200 bg-white ${collapsed ? 'w-14' : 'w-[252px]'}">
      <div class="flex min-h-14 items-center justify-between gap-2 border-b border-slate-100 px-3">
        ${collapsed ? '<span class="sr-only">LIFE HIS Flash</span>' : `<div class="flex min-w-0 items-center gap-2.5">${logo()}</div>`}
        <button class="rounded-md p-1 text-slate-500 hover:bg-slate-100" type="button" id="navigation-toggle" data-action="collapse" aria-label="${collapsed ? 'Expand' : 'Collapse'} navigation" aria-expanded="${!collapsed}">${ic('menu')}</button>
      </div>
      <div class="flex-1 overflow-y-auto px-2.5 pt-3">
        ${registration ? `<button class="btn btn-primary w-full" type="button" data-action="new-registration" title="New registration">${ic('user-plus')}${collapsed ? '<span class="sr-only">New registration</span>' : 'New registration'}</button>` : ''}
        <nav class="mt-4 space-y-0.5" aria-label="Hospital modules">
          ${nav.map(([route,name,icon]) => `${!collapsed && navLabels[route] ? `<p class="mt-3 px-2.5 pb-1 text-[9.5px] font-bold tracking-[.14em] text-slate-500 uppercase">${navLabels[route]}</p>` : ''}
            <a class="flex min-h-9 items-center rounded-lg px-2.5 font-medium ${collapsed ? 'justify-center' : 'gap-2.5'} ${state.route === route ? 'bg-teal-50 text-brand' : 'text-slate-600 hover:bg-slate-50'}" href="#${route}" title="${esc(name)}" ${state.route===route ? 'aria-current="page"' : ''}>
              ${ic(icon)}<span class="${collapsed ? 'sr-only' : 'truncate'}">${esc(name)}</span>${!collapsed && !['dashboard','op','op-billing','accounts','admin'].includes(route) ? '<span aria-hidden="true" class="badge ml-auto">'+(route==='superadmin'?'Company':route==='workbench'?'Preview':'Later')+'</span>' : ''}
            </a>`).join('')}
        </nav>
      </div>
      <div class="border-t border-slate-100 p-2.5">
        <div class="flex items-center gap-2 px-1 pb-2">
          <span class="grid size-8 shrink-0 place-items-center rounded-full bg-teal-100 text-[10px] font-bold text-teal-900">${esc(initials(state.staff.displayName))}</span>
          ${collapsed ? '' : `<strong class="truncate text-[11px]">${esc(state.staff.displayName)}</strong>`}
        </div>
        <button type="button" class="btn w-full px-1" data-action="sign-out" title="Sign out">${ic('log-out')}<span class="${collapsed?'sr-only':''}">Sign out</span></button>
      </div>
    </aside>
    <div class="flex min-w-0 flex-1 flex-col">
      <header class="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-5">
        <div class="hidden min-w-0 items-center gap-1.5 text-slate-500 lg:flex"><span class="truncate">${esc(state.staff.hospitalName)}</span>${ic('chevron-right')}<strong class="truncate text-slate-900">${esc(section)}</strong></div>
        ${can('patient.search') ? `<div id="global-search" class="relative ml-auto w-[min(350px,46vw)] min-w-0">
          <label class="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-slate-500">${ic('search')}
          <span class="sr-only">Search patient, UHID or mobile</span>
          <input id="gsearch" class="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-500" type="search" value="${esc(state.searchTerm)}" placeholder="Search patient, UHID or mobile" autocomplete="off">
          <kbd class="badge hidden sm:inline">Ctrl K</kbd></label>
          <div id="search-results" class="absolute inset-x-0 top-11 z-20" aria-live="polite"></div>
        </div>` : ''}
        <div class="${can('patient.search') ? '' : 'ml-auto'} flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">${ic('building-2')}<span class="hidden md:inline">${esc(state.staff.facilityName)}</span></div>
        <span class="badge" title="Local synthetic data only">Synthetic</span>
      </header>
      <main id="main" class="min-h-0 flex-1 overflow-y-auto"><div class="mx-auto max-w-[1360px] px-5 py-6 md:px-7">
        ${state.banner ? `<p class="alert mb-4" role="alert">${esc(state.banner)}</p>` : ''}${body}
      </div></main>
    </div>
  </div>`;
}

function dashboardSummary(data) {
  const counts=[
    ['OP visits',data.visits,'user-plus'], ['Waiting now',data.waiting,'list-ordered'],
    ['Appointments today',data.appointments,'calendar-days'], ['Completed tokens',data.completed,'check'],
  ];
  const max=Math.max(1,...data.departments.map(row=>row.visits));
  return {
    cards:`<section aria-label="Today’s overview" class="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
      ${counts.map(([label,value,icon])=>`<div class="card p-4">
        <p class="flex items-center gap-2 font-medium text-slate-600"><span class="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-50 text-brand">${ic(icon)}</span>${label}</p>
        <p class="mt-3 text-[27px] font-semibold tabular-nums text-slate-900" data-dashboard-metric="${label}">${value}</p>
      </div>`).join('')}</section>`,
    flow:`<section class="mb-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]" aria-label="Hospital activity">
      <div class="card min-w-0">${cardHead('Department-wise patient flow','OP visits · today at your facility')}
        ${data.departments.length?`<div class="overflow-x-auto px-5 pb-5"><div class="flex h-64 items-end gap-5 border-b border-dashed border-slate-200 pt-6" style="min-width:${Math.max(240,data.departments.length*100)}px">
          ${data.departments.map(row=>`<div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" title="${esc(row.name)}: ${row.visits} OP visits">
            <strong class="text-sm tabular-nums text-slate-700">${row.visits}</strong>
            <div class="w-9 rounded-t bg-brand" style="height:${Math.max(2,row.visits/max*180)}px" aria-hidden="true"></div>
            <span class="flex h-10 items-start justify-center text-center text-xs text-slate-600">${esc(row.name)}</span>
          </div>`).join('')}</div><p class="mt-3 flex items-center gap-2 text-xs text-slate-500"><span class="size-2 rounded-sm bg-brand"></span>Today's OP visits</p></div>`:
          '<p class="px-5 pb-5 text-slate-600">No OP visits recorded today.</p>'}
      </div>
      <aside class="card min-w-0">${cardHead('Reception overview','Today · current facility')}
        <dl class="space-y-4 px-5 pb-5">
          ${[['Waiting for consultation',data.waiting,'text-amber-700'],['Completed queue tokens',data.completed,'text-teal-700'],['Appointments (excluding cancelled)',data.appointments,'text-slate-900']].map(([label,value,color])=>`<div class="flex items-center justify-between gap-3 border-b border-slate-100 pb-3"><dt class="text-sm text-slate-600">${label}</dt><dd class="text-lg font-semibold tabular-nums ${color}">${value}</dd></div>`).join('')}
        </dl><p class="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">IP occupancy, revenue and lab reports are not available yet.</p>
      </aside>
    </section>`,
  };
}

export function dashboard(state, can) {
  const day=state.dashboard?.day;
  const date=day
    ? new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))
    : new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:state.staff.timeZone}).format(new Date());
  const actions=(can('op.registration.create') ? btn('New registration',{action:'new-registration',icon:'user-plus',primary:true}) : '')+
    (can('op.appointments.view') ? btn(can('op.appointments.book')?'Book appointment':'View appointments',
      {action:'review-appointments',icon:'calendar-days'}) : '')+
    (can('op.queue.view') ? btn('Open token queue',{action:'open-queue',icon:'list-ordered'}) : '');
  const destinations=[
    (can('op.registration.view') || can('op.appointments.view')) &&
      ['#op','OP Management','Patient search, appointments and reception','user-plus'],
    (can('admin.masters.view') || can('admin.services.view') || can('admin.groups.view') || can('admin.roles.manage') || can('admin.configuration.manage')) &&
      ['#admin','Administration','Masters, roles and hospital setup','shield-check'],
    (can('finance.account-groups.view') || can('finance.ledgers.view')) &&
      ['#accounts','Accounts','Groups, ledgers and account types','book-open-text'],
  ].filter(Boolean);
  const summary=can('dashboard.view')&&state.dashboard ? dashboardSummary(state.dashboard) : null;
  const loading=can('dashboard.view')&&!state.dashboard&&!state.dashboardError
    ? '<p class="listen mb-4" role="status">Loading today’s overview…</p>' : '';
  return pageHead('Dashboard',date+' · '+state.staff.facilityName,
    can('dashboard.view')?btn('Refresh',{action:'dashboard-refresh',disabled:state.dashboardLoading}):'')+
    (state.dashboardError?`<p class="alert mb-4" role="alert">${esc(state.dashboardError)}</p>`:'')+
    loading+(summary?.cards??'')+
    (actions?`<section aria-label="Quick actions" class="card mb-4 flex flex-wrap items-center gap-2 p-3">
      <h2 class="mx-2 text-[10px] font-semibold uppercase tracking-wide text-slate-600">Quick actions</h2>${actions}</section>`:'')+
    (summary?.flow??'')+
    (destinations.length?`<nav aria-label="Hospital workspaces" class="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      ${destinations.map(([url,label,description,icon])=>`<a href="${url}" class="card flex items-center gap-3 p-4 hover:border-teal-600">
        <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-brand">${ic(icon)}</span>
        <span><strong class="block">${label}</strong><span class="text-sm text-slate-600">${description}</span></span></a>`).join('')}</nav>`:'')+
    (can('op.queue.view') ? queueView(state.queue,state.staff.timeZone,state.queueError) :
      '<p class="card p-5">Use the navigation to open your hospital workspace.</p>');
}

export function handoffView(state) {
  if (!state.handoff) {
    return pageHead('OP Billing','Registration handoff') + '<p class="listen">Open a patient from registration or search to review the billing handoff. Billing and payment posting are planned for a later slice.</p>';
  }
  const {patient, token, consultant} = state.handoff;
  return pageHead('OP Billing','Registration handoff') + `<section class="card max-w-xl">
    ${cardHead(patient.name, patient.uhid + (token ? ' · Token ' + token.code : ''), 'Unposted')}
    <div class="space-y-3 px-5 pb-5">
      <p class="listen">Billing and payment posting are planned for a later slice.</p>
      ${state.options && consultant ? `<div class="rounded-lg border border-slate-200 p-3">${feeRows(estimate(state.options,consultant.id))}</div>` : ''}
      ${state.handoffPayment ? `<p class="text-slate-500">Selected for handoff · ${esc(state.handoffPayment)}</p>` : ''}
      ${btn('Back to OP Management',{action:'return-op'})}
    </div>
  </section>`;
}

export function mastersView(state, can) {
  const title = pageHead('Administration','Core masters · read-only in Slice 1');
  if (!can('admin.masters.view')) return title + '<p class="alert">Your staff role cannot view Administration masters.</p>';
  if (!state.masters) return title + `<p class="listen" role="status">${esc(state.mastersError || 'Loading core masters…')}</p>`;
  const data = state.masters;
  const groups = [
    ['Departments',['Code','Name'],data.departments.map(d=>[d.id,d.name])],
    ['Consultants',['Code','Name','Department','Room'],data.consultants.map(d=>[d.id,d.name,d.departmentId,d.room])],
    ['Service & tariff master',['Code','Service','Standard (INR)'],data.services.map(d=>[d.code,d.name,d.standardMinor / 100])],
    ['Role assignments',['Role','Active staff'],data.roles.map(r=>[r.name,r.assignedStaff])],
  ];
  return title + `<div class="grid gap-4 lg:grid-cols-2">${groups.map(([label,headers,rows])=>`<section class="card">${cardHead(label,'Current synthetic facility scope')}${table(headers,rows)}</section>`).join('')}</div>`;
}

export function futureModule(route) {
  const label=nav.find(x=>x[0]===route)?.[1];
  if(route==='superadmin') {
    return pageHead(label,'Company workspace') + '<p class="card p-5">Company Super Admin uses a separate operator sign-in. This hospital account cannot open the company workspace.</p>';
  }
  return pageHead(label,'LIFE HIS Flash') + '<p class="card p-5">This module is pending. For connected workflows, open <a class="font-semibold underline" href="#op">OP Management</a> or <a class="font-semibold underline" href="#admin">Administration</a>.</p>';
}
