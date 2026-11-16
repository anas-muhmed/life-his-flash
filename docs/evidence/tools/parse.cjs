const fs = require('node:fs');
const path = require('node:path');
const stage = process.env.HIS_AUDIT_OUT || '/tmp/lifehis-mode1-audit';
fs.mkdirSync(stage,{recursive:true});
const acorn = require('acorn');
const walk = require('acorn-walk');
const source = fs.readFileSync(path.resolve(__dirname,'../../../reference/LIFE-HIS-Flash (9).html'),'utf8');
const scripts = [...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const main = scripts.at(-1);
const offset = source.slice(0,main.index).split('\n').length - 1;
const js = main[1];
const tree = acorn.parse(js,{ecmaVersion:'latest',locations:true});
const defs = {}, reg = {}, vars = {};
const txt = n => js.slice(n.start,n.end);
const line = n => n.loc.start.line + offset;
const prop = n => n?.type === 'MemberExpression' && !n.computed ? n.property.name : null;
const root = n => n?.type === 'MemberExpression' ? root(n.object) : n?.name;
for (const node of tree.body) {
  if(node.type==='FunctionDeclaration') defs[node.id.name]=node;
  if(node.type==='VariableDeclaration') for (const d of node.declarations) {
    if(d.id.type==='Identifier') {vars[d.id.name]=d.init; if(/FunctionExpression$/.test(d.init?.type)) defs[d.id.name]=d.init;}
  }
  const a=node.expression;
  if(a?.type==='AssignmentExpression' && ['SCREENS','ACT','MODALS','DRAWERS'].includes(root(a.left))) {
    const gn=root(a.left);
    const k=prop(a.left) ?? a.left.property.value;
    (reg[gn] ||= {})[k]={line:line(node),end:a.right.loc.end.line+offset,body:txt(a.right),node:a.right};
  }
}
const collection = n => n?.type === 'MemberExpression' && n.object.name === 'DB' ? (prop(n) ?? '[' + txt(n.property) + ']') : null;
const memberBase = n => n?.type === 'MemberExpression' ? collection(n) ?? memberBase(n.object) : null;
function meta(node) {
  const fields=new Set(), calls=new Set(), dyn=new Set(), stat=new Set(), mutations=new Set(), events=new Set(), links=new Set(), msgs=[];
  walk.full(node,n=>{
    const col=collection(n); if(col) fields.add(col);
    if(n.type==='AssignmentExpression'||n.type==='UpdateExpression'){const t=n.left??n.argument; const c=memberBase(t); if(c) mutations.add(c);}
    if(n.type==='CallExpression'){
      const f=n.callee.name; if(f) calls.add(f);
      if(f==='toast') msgs.push(n.arguments.map(a=>txt(a).slice(0,140)).join(', '));
      if(['openModal','go','nextSeq'].includes(f)) links.add(f+':'+(n.arguments[0]?.value ?? txt(n.arguments[0])));
      const p=prop(n.callee); const c=memberBase(n.callee);
      if(c&&['push','splice','unshift','pop','shift','sort','reverse'].includes(p)) mutations.add(c);
      if(root(n.callee)==='ACT') events.add(prop(n.callee)??txt(n.callee.property));
    }
    if(n.type==='Property' && (n.key.name??n.key.value)==='act' && typeof n.value.value==='string') events.add(n.value.value);
    if(n.type==='TemplateElement'){
      for(const m of n.value.raw.matchAll(/data-act="([\w-]+)"/g)) events.add(m[1]);
      for(const m of n.value.raw.matchAll(/data-act="$/g)) dyn.add('template interpolation');
    }
    if(n.type==='Literal' && typeof n.value==='string' && /^2026-(10|11|12)-/.test(n.value)) stat.add(n.value);
  });
  return {fields:[...fields],calls:[...calls],directMutations:[...mutations],links:[...links],events:[...events],dates:[...stat],dynamic:[...dyn],msgs};
}
const seed = defs.seedDB;
const ret = seed.body.body.find(n=>n.type==='ReturnStatement');
const collections = {};
for(const p of ret.argument.properties){
  const key = p.key.name??p.key.value;
  const init= p.shorthand ? seed.body.body.flatMap(n=>n.declarations??[]).find(d=>d.id.name===key)?.init : p.value;
  const keys = new Set();
  if(init) {
    if(init.type==='ObjectExpression') for (const q of init.properties) keys.add(q.key?.name??q.key?.value??'<spread>');
    else walk.full(init,n=>{if(n.type==='Property') keys.add(n.key.name??n.key.value??'<computed>');});
  }
  collections[key]={line:init?line(init):line(p),keys:[...keys],kind:init?.type};
}
const permissions=Object.fromEntries(vars.ACT_PERM.properties.map(p=>[p.key.name,txt(p.value)]));
const base = Object.fromEntries(Object.entries(defs).map(([k,n])=>[k,{line:line(n), ...meta(n)}]));
function closure(start){
  const seen=new Set(), combined=new Set(), effects=new Set(), helperNames=new Set();
  function visit(m,depth){
    m.fields.forEach(v=>combined.add(v));
    m.directMutations.forEach(v=>effects.add(v));
    for(const c of m.calls) {
      if(c==='saveDB'||c==='resetDB'||c==='nextSeq'||c==='takeStock'||c==='takeBatch'||c==='addStock') helperNames.add(c);
      if(!['render','go','openModal','closeModal','loadDB','seedDB','toast','setPath','getPath','userRoles','can','permFor','saveDB','resetDB'].includes(c)&&base[c]&&!seen.has(c)&&depth<12){
        seen.add(c); visit(base[c],depth+1);
      }
    }
  }
  visit(start,0);
  return {transitiveFields:[...combined],directAndHelperMutations:[...effects],persistence:[...helperNames],helperCalls:[...seen]};
}
for (const group of Object.values(reg)) for (const h of Object.values(group)) {
  Object.assign(h,meta(h.node)); Object.assign(h,closure(h)); delete h.node;
}
const consts={};
for(const k of ['FEATURE_TREE','ACTIONS','NAV','LAB_PARAMS','STATUS_TONE','MASTER','IM','ADMIN_FEATURES','INV_GROUPS','INV_RENDER','PUR_FEATURES','PH_FEATURES','PO_STATUSES','SOAP_SECTIONS','BAR_MOD','NAV_MOD','IM_FEAT','S','TOKEN_PREFIX','APPT_DAYS','CTYPES']){
  const n=vars[k]; if(n)consts[k]={line:line(n),body:txt(n)};
}
fs.writeFileSync(path.join(stage,'parsed.json'),JSON.stringify({reg,collections,permissions,defs:base,consts,scriptCount:scripts.length,topLevel:tree.body.length},null,2));
const results = Object.fromEntries(Object.entries(reg).map(([k,v])=>[k,Object.keys(v).length]));
console.log(JSON.stringify({results,stateCollections:Object.keys(collections).length,permissions:Object.keys(permissions).length,topLevel:tree.body.length,inlines:scripts.filter(x=>x[1].trim()).length,scripts:scripts.length}));
