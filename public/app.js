(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v; else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v);
    }
    kids.forEach((c) => el.append(c));
    return el;
  };

  // Menú de la portada
  const menu = $('.menu'), nav = $('#nav');
  if (menu && nav) {
    const set = (open) => { menu.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
    menu.addEventListener('click', () => set(menu.getAttribute('aria-expanded') !== 'true'));
    $$('a', nav).forEach((a) => a.addEventListener('click', () => set(false)));
  }

  // Copiar enlace
  $$('[data-copy]').forEach((btn) => btn.addEventListener('click', async () => {
    const input = $(btn.dataset.copy);
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand('copy'); }
    const old = btn.innerHTML; btn.innerHTML = '<i class="ti ti-check me-1"></i>Copiado';
    setTimeout(() => { btn.innerHTML = old; }, 1500);
  }));
  $$('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));

  // Listas repetibles (días, horarios, archivos)
  $$('[data-list]').forEach((list) => {
    list.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove]'), add = e.target.closest('[data-add]');
      if (rm) {
        const items = $$('[data-item]', list), item = rm.closest('[data-item]');
        if (items.length > 1) item.remove(); else $$('input', item).forEach((i) => { i.value = ''; });
      } else if (add) {
        const clone = $$('[data-item]', list).pop().cloneNode(true);
        $$('input', clone).forEach((i) => { i.value = ''; });
        add.before(clone); $('input', clone).focus();
      }
    });
  });

  // Padrón: leer el archivo elegido y volcarlo al cuadro de texto
  $$('input[type=file][data-fill]').forEach((inp) => inp.addEventListener('change', async () => {
    if (inp.files[0]) $(inp.dataset.fill).value = await inp.files[0].text();
  }));

  // Código de verificación: solo dígitos
  $$('.code-input').forEach((i) => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, ''); }));

  // Turnos: al enviar con un horario elegido en otra pestaña, nada que hacer; solo scroll al error
  const firstErr = $('.is-invalid, .alert-danger'); if (firstErr && firstErr.scrollIntoView) firstErr.scrollIntoView({ block: 'center' });

  // Constructor de campos
  const box = $('#fields');
  if (box) {
    const types = JSON.parse(box.dataset.types), locked = box.hasAttribute('data-locked');
    let fields = JSON.parse(box.dataset.fields || '[]');
    const withOptions = (t) => t === 'select' || t === 'radio';
    const render = () => {
      box.replaceChildren(...fields.map((f, i) => {
        const label = h('input', { class: 'form-control', value: f.label, placeholder: 'Pregunta o dato a pedir', disabled: locked, 'aria-label': 'Nombre del campo' });
        label.addEventListener('input', () => { f.label = label.value; });
        const type = h('select', { class: 'form-select', disabled: locked, 'aria-label': 'Tipo de campo' },
          ...Object.entries(types).map(([k, v]) => h('option', { value: k, selected: k === f.type }, v)));
        type.addEventListener('change', () => { f.type = type.value; render(); });
        const req = h('input', { class: 'form-check-input', type: 'checkbox', checked: !!f.required, disabled: locked });
        req.addEventListener('change', () => { f.required = req.checked; });
        const btn = (icon, title, fn, off) => { const b = h('button', { type: 'button', class: 'btn btn-icon btn-sm', title, disabled: off || locked, 'aria-label': title }); b.innerHTML = `<i class="ti ti-${icon}"></i>`; b.addEventListener('click', fn); return b; };
        const move = (d) => () => { [fields[i], fields[i + d]] = [fields[i + d], fields[i]]; render(); };
        const row = h('div', { class: 'field-row' },
          h('div', { class: 'row g-2 align-items-center' },
            h('div', { class: 'col-12' }, label), h('div', { class: 'col' }, type),
            h('div', { class: 'col-auto' }, h('label', { class: 'form-check mb-0' }, req, h('span', { class: 'form-check-label' }, 'Obligatorio'))),
            h('div', { class: 'col-auto btn-list flex-nowrap' }, btn('arrow-up', 'Subir', move(-1), i === 0), btn('arrow-down', 'Bajar', move(1), i === fields.length - 1),
              btn('trash', 'Quitar campo', () => { fields.splice(i, 1); render(); }))));
        if (withOptions(f.type)) {
          const opts = h('textarea', { class: 'form-control mt-2', rows: 3, placeholder: 'Opciones, una por línea', disabled: locked, 'aria-label': 'Opciones' });
          opts.value = (f.options || []).join('\n');
          opts.addEventListener('input', () => { f.options = opts.value.split('\n').map((s) => s.trim()).filter(Boolean); });
          row.append(opts);
        }
        return row;
      }));
    };
    render();
    const add = $('#add-field');
    if (add) add.addEventListener('click', () => { fields.push({ label: '', type: 'text', required: false, options: [] }); render(); $$('.field-row input.form-control', box).pop().focus(); });
    $('#edit-form').addEventListener('submit', () => { $('#fields-json').value = JSON.stringify(fields); });
  }
})();
