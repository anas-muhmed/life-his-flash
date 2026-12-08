export const productName = 'Zoe HIS';
export const logoUrl = '/zoe-logo.webp';
export const logoMark = (width=32,height=40) =>
  `<img class="zoe-logo" src="${logoUrl}" width="${width}" height="${height}" alt="">`;

export function auroraSignIn({heading,access,formId,loginLabel,footer,error,icon}) {
  return `<main class="zoe-signin">
    <div class="zoe-signin-art">
      <div class="zoe-wordmark">${logoMark(74,88)}<span><strong>${productName}</strong><small>HOSPITAL OS</small></span></div>
      <p class="zoe-purpose">Hospital<br>Information<br>System</p>
    </div>
    <section class="zoe-signin-panel" aria-labelledby="zoe-signin-title">
      <p class="zoe-signin-access">${access}</p>
      <h1 id="zoe-signin-title">${heading}</h1>
      <form id="${formId}">
        <label>${loginLabel}<span class="zoe-field">${icon('user-check')}<input id="zoe-login" name="login" type="text" autocapitalize="none" spellcheck="false" autocomplete="username" placeholder="Enter username or email" required></span></label>
        <label>Password<span class="zoe-field">${icon('lock')}<input id="zoe-password" name="password" type="password" autocomplete="current-password" placeholder="Enter password" required></span></label>
        ${error ? `<p class="zoe-signin-error" role="alert">${error}</p>` : ''}
        <button class="zoe-submit" type="submit"><span>Sign in</span>${icon('chevron-right')}</button>
      </form>
      <div class="zoe-signin-footer">${footer}</div>
    </section>
  </main>`;
}

export function beginAuroraLoading(surface,message='Opening workspace…') {
  const loader=document.createElement('div');
  loader.className='zoe-entrance';
  loader.setAttribute('role','status');
  loader.innerHTML=`<span class="zoe-formation" aria-hidden="true"><i></i><i></i><i></i>${logoMark(64,82)}</span><strong>${productName}</strong><span>${message}</span>`;
  const timer=setTimeout(()=>surface.append(loader),240);
  return ()=>{clearTimeout(timer);loader.remove();};
}
