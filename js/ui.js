// Общие элементы интерфейса: модальные окна, тосты, конфетти.
import { sound } from './audio.js';

export const ICONS = {
  check: '<svg viewBox="0 0 24 24"><path d="m5 12 4 4 10-10"/></svg>',
  coin: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.6 1.6 0 0 1 0 3.2h-3a1.6 1.6 0 0 0 0 3.2h4"/></svg>',
  gift: '<svg viewBox="0 0 24 24"><path d="M4 9h16v11H4z"/><path d="M2 6h20v4H2zM12 6v14"/><path d="M12 6C12 6 9 2.5 6.5 4.5 4.4 6.2 6 9 6 9M12 6s3-3.5 5.5-1.5C19.6 6.2 18 9 18 9"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M6 11h12v9H6z"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  error: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h4l1.5-2h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5H6a1 1 0 0 0-1 1v9"/></svg>',
  cube: '<svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>',
};

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallback());
  }
  return Promise.resolve(fallback());
  function fallback() {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

/* ------------------------------------------------------------------ toasts */

const toastRoot = () => document.getElementById('toasts');

export function toast(text, kind = 'info', icon = null) {
  const root = toastRoot();
  if (!root) return;
  const ico = icon || (kind === 'good' ? 'check' : kind === 'bad' ? 'error' : kind === 'gold' ? 'coin' : 'info');
  const node = el(`<div class="toast ${kind}">
    <span class="ico">${ICONS[ico] || ICONS.info}</span>
    <span class="msg">${text}</span>
  </div>`);
  root.appendChild(node);
  while (root.children.length > 4) root.removeChild(root.firstElementChild);
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 260);
  }, 3600);
}

/* ---------------------------------------------------------------- confetti */

let confettiRaf = null;

export function confetti(power = 1) {
  const canvas = document.getElementById('confetti');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const colors = ['#ff5c6c', '#ffc44d', '#46d598', '#5b8cff', '#c56bff', '#ffffff'];
  const parts = [];
  const n = Math.floor(90 * power);
  for (let i = 0; i < n; i++) {
    parts.push({
      x: W / 2 + (Math.random() - 0.5) * W * 0.4,
      y: H * 0.38 + (Math.random() - 0.5) * 80,
      vx: (Math.random() - 0.5) * 11,
      vy: -Math.random() * 11 - 3,
      g: 0.32 + Math.random() * 0.16,
      s: 4 + Math.random() * 6,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      c: colors[(Math.random() * colors.length) | 0],
      life: 1,
    });
  }
  cancelAnimationFrame(confettiRaf);
  const start = performance.now();
  const draw = (t) => {
    const dt = Math.min(3, (t - start) / 16.7);
    ctx.clearRect(0, 0, W, H);
    let alive = 0;
    for (const p of parts) {
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      p.life -= 0.006 * dt;
      if (p.y < H + 40 && p.life > 0) alive++;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    if (alive > 0 && t - start < 4200) {
      confettiRaf = requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, W, H);
    }
  };
  confettiRaf = requestAnimationFrame(draw);
}

/* ------------------------------------------------------------------ modals */

let modalState = null;

export function isModalOpen() {
  return !!modalState;
}

export function closeModal(instant = false) {
  if (!modalState) return;
  const st = modalState;
  modalState = null;
  document.removeEventListener('keydown', st.onKey);
  const root = document.getElementById('modalRoot');
  if (instant) {
    root.innerHTML = '';
    root.classList.remove('open');
  } else {
    st.card.classList.remove('show');
    st.backdrop.classList.remove('show');
    setTimeout(() => {
      if (modalState) return;
      root.innerHTML = '';
      root.classList.remove('open');
    }, 210);
  }
  st.onClose?.();
}

export function openModal({ title = '', subtitle = '', body = '', actions = [], size = '', dismissible = true, onMount, onClose }) {
  closeModal(true);
  const root = document.getElementById('modalRoot');
  root.classList.add('open');
  root.innerHTML = '';

  const backdrop = el('<div class="modal-backdrop"></div>');
  const wrap = el('<div class="modal"></div>');
  const card = el(`<div class="modal-card ${size}"></div>`);

  const head = el(`<div class="modal-head">
    <div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
    <button class="modal-close" aria-label="Закрыть"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
  </div>`);
  const bodyEl = el('<div class="modal-body"></div>');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);

  const foot = el('<div class="modal-foot"></div>');
  for (const a of actions) {
    const btn = el(`<button class="btn ${a.kind || ''}">${a.label}</button>`);
    btn.addEventListener('click', () => a.onClick?.({ close: () => closeModal(), card, body: bodyEl }));
    if (a.id) btn.id = a.id;
    foot.appendChild(btn);
  }

  card.appendChild(head);
  card.appendChild(bodyEl);
  if (actions.length) card.appendChild(foot);
  wrap.appendChild(card);
  root.appendChild(backdrop);
  root.appendChild(wrap);

  const closeBtn = head.querySelector('.modal-close');
  if (dismissible) {
    closeBtn.addEventListener('click', () => closeModal());
    backdrop.addEventListener('click', () => closeModal());
  } else {
    closeBtn.remove();
  }

  const onKey = (e) => {
    if (e.key === 'Escape' && dismissible) {
      e.stopPropagation();
      closeModal();
    }
  };
  document.addEventListener('keydown', onKey);

  modalState = { card, backdrop, onKey, onClose };
  requestAnimationFrame(() => {
    backdrop.classList.add('show');
    card.classList.add('show');
  });

  onMount?.(bodyEl, { close: () => closeModal(), card });
  return { close: () => closeModal(), card, body: bodyEl };
}

export function fmtDate(ts) {
  try {
    return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch (_) {
    return '';
  }
}

export function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

export { sound };
