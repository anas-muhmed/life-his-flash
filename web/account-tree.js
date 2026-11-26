const rootOrder=['asset','liability','income','expense'];
const byCode=(a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}) || a.id.localeCompare(b.id);

export function accountTree(groups, ledgers, types) {
  const byId=new Map(groups.map(group=>[group.id,group]));
  const names=new Map(types.map(type=>[type.id,type.name]));
  const children=new Map(), leaves=new Map();
  for(const group of groups) {
    if(!children.has(group.parentId)) children.set(group.parentId,[]);
    children.get(group.parentId).push(group);
  }
  for(const ledger of ledgers) {
    if(!leaves.has(ledger.groupId)) leaves.set(ledger.groupId,[]);
    leaves.get(ledger.groupId).push(ledger);
  }
  for(const items of children.values()) items.sort(byCode);
  for(const items of leaves.values()) items.sort(byCode);
  const roots=(children.get(null)??[]).sort((a,b)=>rootOrder.indexOf(a.rootKind)-rootOrder.indexOf(b.rootKind));
  const flat=[], stack=roots.map(item=>({item,depth:0})).reverse();
  while(stack.length) {
    const row=stack.pop();
    flat.push(row);
    const branch=children.get(row.item.id)??[];
    for(let i=branch.length-1;i>=0;i--) stack.push({item:branch[i],depth:row.depth+1});
  }

  function rows(open, search, selected) {
    const q=search.trim().toLowerCase();
    const inside=new Set(), visible=new Set(), visibleLedgers=new Set();
    if(q) {
      for(const {item} of flat) {
        const match=(item.code+' '+item.name).toLowerCase().includes(q);
        if(match || (ledgers.length && inside.has(item.parentId))) inside.add(item.id);
        if(inside.has(item.id)) visible.add(item.id);
        for(const ledger of leaves.get(item.id)??[]) {
          if(inside.has(item.id) || (ledger.code+' '+ledger.name+' '+names.get(ledger.typeId)).toLowerCase().includes(q)) {
            visibleLedgers.add(ledger.id);
            visible.add(item.id);
          }
        }
      }
      for(let i=flat.length-1;i>=0;i--) {
        const {item}=flat[i];
        if(item.parentId && visible.has(item.id)) visible.add(item.parentId);
      }
    }

    const result=[], pending=roots.map(item=>({item,depth:0,ledger:false})).reverse();
    while(pending.length) {
      const row=pending.pop(), id=row.item.id;
      if(row.ledger) {
        result.push({...row,type:names.get(row.item.typeId),selected:id===selected});
        continue;
      }
      if(q&&!visible.has(id)) continue;
      const groupRows=(children.get(id)??[]).filter(child=>!q||visible.has(child.id));
      const ledgerRows=(leaves.get(id)??[]).filter(ledger=>!q||visibleLedgers.has(ledger.id));
      const hasChildren=groupRows.length+ledgerRows.length>0;
      const expanded=hasChildren&&(!!q||open.has(id));
      result.push({...row,hasChildren,expanded,selected:id===selected});
      if(!expanded) continue;
      for(let i=ledgerRows.length-1;i>=0;i--) pending.push({item:ledgerRows[i],depth:row.depth+1,ledger:true});
      for(let i=groupRows.length-1;i>=0;i--) pending.push({item:groupRows[i],depth:row.depth+1,ledger:false});
    }
    return result;
  }

  function path(id) {
    const parts=[];
    for(let item=byId.get(id);item;item=byId.get(item.parentId)) parts.push(item);
    return parts.reverse();
  }

  return {groups:flat,byId,rows,path};
}
