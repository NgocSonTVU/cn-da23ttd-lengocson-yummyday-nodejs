/* YummyDay V16: site access requires a fresh authenticated browser-tab session. */
(() => {
  'use strict';
  // Drop legacy persistent tokens left by older YummyDay versions.
  try {localStorage.removeItem('token');localStorage.removeItem('user');localStorage.removeItem('ydc-contact-session-v1');localStorage.removeItem('ydc-contact-profile-v2');} catch {}
  const token=sessionStorage.getItem('token');
  const user=sessionStorage.getItem('user');
  if (!token || !user) {
    document.documentElement.style.visibility='hidden';
    location.replace('/auth.html');
    return;
  }
  window.yummydayLogout=async () => {
    const oldToken=sessionStorage.getItem('token');
    sessionStorage.removeItem('token');sessionStorage.removeItem('user');
    sessionStorage.removeItem('ydc-contact-session-v1');
    sessionStorage.removeItem('ydc-contact-profile-v2');
    try {localStorage.removeItem('token');localStorage.removeItem('user');} catch {}
    try {
      await fetch('/api/auth/logout', {method:'POST',credentials:'same-origin',keepalive:true,
        headers:oldToken?{Authorization:'Bearer '+oldToken}:{}});
    } catch {}
    location.replace('/auth.html');
  };
})();
