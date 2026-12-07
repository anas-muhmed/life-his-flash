import './category-filter.css';

export function categoryFilter({label,name,action,selected,options,esc}) {
  return `<div class="category-filter" role="group" aria-label="${esc(label)}">
    ${options.map(({value,label,short=label,count},index)=>{
      const countMarkup=count==null?'':`<span class="category-filter-count" aria-hidden="true">${esc(String(count))}</span>`;
      const accessibleName=count==null?label:`${label}, ${count}`;
      const actionAttrs=action?`data-act="${esc(action)}" data-v="${esc(value)}"`:'';
      return `<button type="button" id="${esc(name)}-${index}" name="${esc(name)}" value="${esc(value)}"
        ${actionAttrs} aria-label="${esc(accessibleName)}" aria-pressed="${value===selected}">
        ${esc(short)}${countMarkup}
      </button>`;
    }).join('')}
  </div>`;
}
