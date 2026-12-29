/* YummyDay V21 — public profile UI; keep favorites/history handlers in index.html. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const API = '/api';
  const csrfFreeHeaders = () => {
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    return {Authorization: `Bearer ${token}`};
  };
  async function parseResponse(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `Không thể xử lý yêu cầu (${response.status}).`);
    return data;
  }
  const showStatus = (id, text, success = false) => {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = `small ${success ? 'text-success' : 'text-danger'}`;
  };
  const avatar = $('profileAvatarPreview');
  let lastProfile = null;
  function drawAvatar(profile) {
    if (!avatar) return;
    lastProfile = profile;
    const label = String(profile.full_name || profile.username || 'Y').trim();
    const initial = label.slice(0,1).toLocaleUpperCase('vi-VN') || 'Y';
    avatar.replaceChildren();
    if (profile.avatar_url && /^\/uploads\/avatars\/user-\d+\.(png|jpg|webp)(\?v=\d+)?$/.test(profile.avatar_url)) {
      const image = document.createElement('img');
      image.alt = `Ảnh đại diện của ${label}`;
      image.src = profile.avatar_url;
      image.onerror = () => { avatar.textContent = initial; };
      avatar.append(image);
    } else avatar.textContent = initial;
    const nav = document.querySelector('.yd-account-avatar');
    if (nav) {
      nav.replaceChildren();
      if (profile.avatar_url && avatar.querySelector('img')) {
        const image = avatar.querySelector('img').cloneNode();
        image.alt = '';
        image.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:50%';
        nav.append(image);
      } else nav.textContent = initial;
    }
  }
  window.YummyProfileV21 = {renderProfile: drawAvatar};

  $('profilePasswordForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const passwordForm = event.currentTarget;
    const old = $('profileCurrentPassword').value;
    const pass = $('profileNewPassword').value;
    const confirm = $('profileConfirmPassword').value;
    const button = event.currentTarget.querySelector('button[type="submit"]');
    if (pass.length < 8 || pass.length > 72) return showStatus('profilePasswordStatus', 'Mật khẩu mới phải từ 8 đến 72 ký tự.');
    if (pass !== confirm) return showStatus('profilePasswordStatus', 'Mật khẩu nhập lại không khớp.');
    if (old === pass) return showStatus('profilePasswordStatus', 'Mật khẩu mới phải khác mật khẩu hiện tại.');
    button.disabled = true;
    try {
      const response = await fetch(`${API}/me/change-password`, {
        method: 'POST',
        headers: {...csrfFreeHeaders(), 'Content-Type': 'application/json'},
        body: JSON.stringify({current_password: old,new_password: pass})
      });
      const data = await parseResponse(response);
      passwordForm.reset();
      showStatus('profilePasswordStatus', (data.message || 'Đã đổi mật khẩu.') + ' Đang chuyển đến trang đăng nhập...', true);
      // Không giữ phiên đăng nhập sau khi thay đổi thông tin bí mật.
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setTimeout(() => { location.assign('/auth.html'); }, 1300);
    } catch (err) {
      showStatus('profilePasswordStatus', err.message);
      button.disabled = false;
    }
  });

  $('profileAvatarInput')?.addEventListener('change', async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) {
      input.value = '';
      return showStatus('profileAvatarStatus', 'Chỉ nhận JPG, PNG hoặc WebP.');
    }
    if (file.size > 2 * 1024 * 1024) {
      input.value = '';
      return showStatus('profileAvatarStatus', 'Ảnh phải nhỏ hơn hoặc bằng 2 MB.');
    }
    showStatus('profileAvatarStatus', 'Đang cập nhật ảnh đại diện...', true);
    try {
      const form = new FormData(); form.set('avatar', file);
      const response = await fetch(`${API}/me/avatar`, {method: 'POST',headers: csrfFreeHeaders(),body: form});
      const data = await parseResponse(response);
      drawAvatar({...lastProfile,avatar_url:data.avatar_url});
      showStatus('profileAvatarStatus', 'Đã lưu ảnh đại diện.', true);
    } catch (err) { showStatus('profileAvatarStatus', err.message); }
    finally {input.value = '';}
  });
})();
