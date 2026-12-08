import sourceMark from './logo-icon.webp';

export const product = 'Zoe HIS';

export function brandLockup() {
  return `<span class="brand-lockup"><img src="${sourceMark}" alt="" width="33" height="42"><span>${product}</span></span>`;
}

export function signature(treatment) {
  return `<div class="signature" data-treatment="${treatment}" aria-hidden="true">
    <div class="signature-mark" style="--source-mark:url('${sourceMark}')">
      <span></span><span></span><span></span>
      <img src="${sourceMark}" alt="" width="64" height="82">
    </div>
    <div class="signature-name">${product}</div>
  </div>`;
}
