/* Artículos: lista, lectura y guardado en este dispositivo (IndexedDB). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.from((r || document).querySelectorAll(s)); };
  var ACEPTA = '.pdf,.doc,.docx,.rtf,.txt,.json,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf,text/rtf,text/plain,application/json,image/*';
  var arts = [], act = null, editando = false;

  /* ---------- Guardado ---------- */
  var bd = new Promise(function (ok, mal) {
    var r = indexedDB.open('articulos', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('art', { keyPath: 'id' }); r.result.createObjectStore('orig'); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { mal(r.error); };
  });
  function op(tabla, modo, f) {
    return bd.then(function (d) {
      return new Promise(function (ok, mal) {
        var t = d.transaction(tabla, modo), r = f(t.objectStore(tabla));
        t.oncomplete = function () { ok(r && r.result); }; t.onabort = t.onerror = function () { mal(t.error); };
      });
    });
  }
  function guarda(a, tocado) {
    if (tocado !== false) a.mod = Date.now();
    return op('art', 'readwrite', function (s) { return s.put(a); }).catch(function (e) {
      avisa(e && e.name === 'QuotaExceededError' ? 'No queda espacio en el dispositivo' : 'No se ha podido guardar'); throw e;
    });
  }
  async function quita(id) {
    await op('art', 'readwrite', function (s) { return s.delete(id); });
    await op('orig', 'readwrite', function (s) { return s.delete(id); });
  }
  var K = 'articulos.ajustes', aj = { cuerpo: innerWidth >= 700 ? 22 : 19, letra: 'serif', inter: 1.6, ancho: 34, just: 0, orden: 'nuevo' };
  try { Object.assign(aj, JSON.parse(localStorage.getItem(K)) || {}); } catch (e) {}
  function guardaAj() { try { localStorage.setItem(K, JSON.stringify(aj)); } catch (e) {} }

  /* ---------- Avisos y hojas ---------- */
  var tAv;
  function avisa(t, boton, f) {
    var a = $('#aviso'); a.firstChild.textContent = t; a.lastChild.textContent = boton || ''; a.style.paddingRight = boton ? '' : '1rem';
    a.lastChild.onclick = function () { a.hidden = true; f(); }; a.hidden = false;
    clearTimeout(tAv); tAv = setTimeout(function () { a.hidden = true; }, boton ? 7000 : 3500);
  }
  function ico(n) { return '<svg class="i"><use href="#s-' + n + '"/></svg>'; }
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h) e.innerHTML = h; return e; }
  function menu(titulo, ops, texto) {
    var d = $('#dMenu'); d.innerHTML = '';
    if (titulo) { var h = el('h2'); h.textContent = titulo; d.append(h); }
    if (texto) { var p = el('p'); p.textContent = texto; d.append(p); }
    ops.filter(Boolean).forEach(function (o) {
      var b = el('button', 'op' + (o.mal ? ' mal' : ''), ico(o.i) + '<span></span>');
      b.lastChild.textContent = o.t; if (o.s) { var s = el('small'); s.textContent = o.s; b.lastChild.append(s); }
      b.onclick = function () { d.close(); o.f(); }; d.append(b);
    });
    d.showModal();
  }
  function pide(titulo, valor, largo, boton, f) {
    var d = $('#dMenu'); d.innerHTML = '';
    var h = el('h2'), c = el(largo ? 'textarea' : 'input'), p = el('div', 'pie'), no = el('button', 'boton'), si = el('button', 'boton pral');
    h.textContent = titulo; c.value = valor; c.setAttribute('aria-label', titulo); no.textContent = 'Cancelar'; si.textContent = boton;
    no.onclick = function () { d.close(); }; si.onclick = function () { var v = c.value.trim(); if (v) { d.close(); f(v); } else c.focus(); };
    if (!largo) c.onkeydown = function (e) { if (e.key === 'Enter') si.click(); };
    p.append(no, si); d.append(h, c, p); d.showModal(); c.focus();
  }
  $$('dialog').forEach(function (d) { d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); });

  /* ---------- Tema y letra ---------- */
  function pintaTema() {
    var t = HSTema.actual();
    $$('[data-tema-btn] use').forEach(function (u) { u.setAttribute('href', t === 'claro' ? '#s-luna' : '#s-sol'); });
    $$('[data-tema-op]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.temaOp === t); });
  }
  $$('[data-tema-btn]').forEach(function (b) { b.onclick = function () { HSTema.cambiar(); }; });
  $$('[data-tema-op]').forEach(function (b) { b.onclick = function () { HSTema.poner(b.dataset.temaOp); }; });
  document.addEventListener('hs-tema', pintaTema); pintaTema();
  function aplicaAj() {
    var s = $('#hoja').style;
    s.setProperty('--cuerpo', aj.cuerpo); s.setProperty('--inter', aj.inter); s.setProperty('--ancho', aj.ancho);
    s.setProperty('--letra', 'var(--' + aj.letra + ')'); s.setProperty('--alin', +aj.just ? 'justify' : 'left'); s.setProperty('--guion', +aj.just ? 'auto' : 'manual');
    $('#oCuerpo').textContent = aj.cuerpo;
    $$('[data-aj]').forEach(function (b) { var p = b.dataset.aj.split(':'); b.setAttribute('aria-pressed', String(aj[p[0]]) === p[1]); });
  }
  function cambiaAj(f) { var p = sitio(); f(); aplicaAj(); guardaAj(); vuelve(p); }
  $$('[data-aj]').forEach(function (b) { b.onclick = function () { cambiaAj(function () { var p = b.dataset.aj.split(':'); aj[p[0]] = p[0] === 'letra' ? p[1] : +p[1]; }); }; });
  $$('[data-paso]').forEach(function (b) { b.onclick = function () { cambiaAj(function () { aj.cuerpo = Math.max(14, Math.min(44, aj.cuerpo + (b.dataset.paso.indexOf('-') > 0 ? -1 : 1))); }); }; });
  aplicaAj();

  /* ---------- Lista ---------- */
  var filtro = 'pend', q = '';
  function donde(a) { return a.arch ? 'arch' : a.leido ? 'leid' : 'pend'; }
  function vivos() { return arts.filter(function (a) { return !a.borrado; }); }
  function norma(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function minutos(a) { return Math.max(1, Math.round(a.pal / 220)) + ' min'; }
  function grupo(ts) {
    var d = new Date(ts), h = new Date(), dia = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()); }, n = Math.round((dia(h) - dia(d)) / 864e5);
    if (n <= 0) return 'Hoy'; if (n === 1) return 'Ayer'; if (n < 7) return 'Últimos 7 días';
    var m = d.toLocaleDateString('es', { month: 'long', year: 'numeric' }); return m[0].toUpperCase() + m.slice(1);
  }
  function fecha(ts) { var d = new Date(ts); return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
  function pinta() {
    var v = vivos(), cont = { pend: 0, leid: 0, arch: 0 }; v.forEach(function (a) { cont[donde(a)]++; });
    $$('#filtros button').forEach(function (b) { b.setAttribute('aria-selected', !q && b.dataset.f === filtro); b.lastChild.textContent = cont[b.dataset.f] || ''; });
    var qs = norma(q).split(/\s+/).filter(Boolean);
    var l = v.filter(function (a) {
      if (!qs.length) return donde(a) === filtro;
      var t = norma(a.titulo + ' ' + Extraer.plano(a.html)); return qs.every(function (p) { return t.indexOf(p) >= 0; });
    }).sort(function (a, b) { return aj.orden === 'viejo' ? a.fecha - b.fecha : b.fecha - a.fecha; });
    var c = $('#arts'), g = ''; c.innerHTML = '';
    l.forEach(function (a) {
      var gg = grupo(a.fecha); if (gg !== g) { g = gg; var h = el('div', 'dia'); h.textContent = g; c.append(h); }
      var d = el('div', 'art' + (a.leido ? ' leido' : '')), e = el('a'), t = el('h2'), p = el('p'), b = el('button', 'ic', ico('puntos'));
      e.href = '#' + a.id; t.textContent = a.titulo;
      p.textContent = [fecha(a.fecha), a.tipo, minutos(a), qs.length && donde(a) !== 'pend' ? (a.arch ? 'archivado' : 'leído') : ''].filter(Boolean).join(' · ');
      e.append(t, p); if (!a.leido && a.pct > .02) { var r = el('div', 'barra', '<i></i>'); r.firstChild.style.width = Math.round(a.pct * 100) + '%'; e.append(r); }
      b.setAttribute('aria-label', 'Opciones de ' + a.titulo); b.onclick = function () { opciones(a); };
      d.append(e, b); c.append(d);
    });
    var z = $('#vacio'), hay = $('#cargas').children.length; z.hidden = !!l.length || !!hay;
    var m = qs.length ? ['Sin resultados', 'Ningún artículo contiene «' + q + '».'] : filtro === 'leid' ? ['Aún no hay leídos', 'Al marcar un artículo como leído pasa aquí.'] : filtro === 'arch' ? ['El archivo está vacío', 'Aquí se guarda lo que quieras conservar fuera de la lista.']
      : v.length ? ['Nada pendiente', 'Has leído todo lo que tenías.'] : ['Añade tu primer artículo', 'PDF, Word o capturas de pantalla. Se quedan guardados en este dispositivo.'];
    z.children[0].textContent = m[0]; z.children[1].textContent = m[1];
  }
  $$('#filtros button').forEach(function (b) { b.onclick = function () { filtro = b.dataset.f; if (q) cierraBusca(); pinta(); }; });
  function cierraBusca() { q = ''; $('#busca').value = ''; $('#busca').hidden = true; $('#bBusca').setAttribute('aria-pressed', 'false'); }
  $('#bBusca').onclick = function () { if ($('#busca').hidden) { $('#busca').hidden = false; this.setAttribute('aria-pressed', 'true'); $('#busca').focus(); } else { cierraBusca(); pinta(); } };
  var tB; $('#busca').oninput = function () { clearTimeout(tB); tB = setTimeout(function () { q = $('#busca').value.trim(); pinta(); }, 150); };
  $('#bMenu').onclick = function () {
    menu('Artículos', [
      { i: 'orden', t: aj.orden === 'viejo' ? 'Ordenar: primero los más nuevos' : 'Ordenar: primero los más antiguos', f: function () { aj.orden = aj.orden === 'viejo' ? 'nuevo' : 'viejo'; guardaAj(); pinta(); } },
      vivos().length && { i: 'envia', t: 'Guardar copia o pasar a otro dispositivo', s: 'Un archivo con todos los textos; allí se abre con Añadir', f: function () { exporta(vivos(), 'articulos'); } }
    ]);
  };

  /* ---------- Acciones ---------- */
  function refresca() { if (act) pintaBotones(); pinta(); }
  function marca(a, campo, v, msg) {
    var antes = { leido: a.leido, arch: a.arch }; a[campo] = v; guarda(a); refresca();
    avisa(msg, 'Deshacer', function () { Object.assign(a, antes); guarda(a); refresca(); });
  }
  function leido(a) { marca(a, 'leido', !a.leido, a.leido ? 'Vuelve a estar por leer' : 'Marcado como leído'); }
  function archiva(a) { marca(a, 'arch', !a.arch, a.arch ? 'Sacado del archivo' : 'Archivado'); }
  function borra(a) {
    a.borrado = Date.now(); guarda(a); if (act === a) sal(); pinta();
    var t = setTimeout(function () { if (a.borrado) { arts = arts.filter(function (x) { return x !== a; }); quita(a.id); } }, 8000);
    avisa('Artículo borrado', 'Deshacer', function () { clearTimeout(t); delete a.borrado; guarda(a); pinta(); });
  }
  function opciones(a, dentro) {
    var o = a.orig || {};
    menu(a.titulo, [
      { i: 'ok', t: a.leido ? 'Marcar como no leído' : 'Marcar como leído', f: function () { leido(a); } },
      { i: 'caja', t: a.arch ? 'Sacar del archivo' : 'Archivar', f: function () { archiva(a); } },
      { i: 'lapiz', t: 'Cambiar el título', f: function () { pide('Título', a.titulo, false, 'Guardar', function (v) { a.titulo = v; guarda(a); if (act === a) $('#tit').textContent = v; pinta(); }); } },
      dentro && { i: 'texto', t: 'Corregir el texto', f: edita },
      { i: 'hojas', t: 'Añadir más páginas al final', s: 'Capturas u otro documento', f: function () { elige(function (fs) { encola(fs, a); }); } },
      o.ver && { i: 'ojo', t: 'Ver el original', f: function () { verOriginal(a); } },
      o.n && !o.ver && { i: 'ojo', t: 'Abrir el original', f: function () { abreOriginal(a); } },
      o.pdf && { i: 'otra', t: 'Volver a leerlo como imagen', s: 'Si el texto ha salido con letras raras', f: function () { relee(a); } },
      { i: 'copia', t: 'Copiar el texto', f: function () { navigator.clipboard.writeText(a.titulo + '\n\n' + Extraer.plano(a.html)).then(function () { avisa('Texto copiado'); }, function () { avisa('No se ha podido copiar'); }); } },
      { i: 'envia', t: 'Pasar a otro dispositivo', f: function () { exporta([a], a.titulo); } },
      { i: 'borra', t: 'Borrar', mal: true, f: function () { borra(a); } }
    ]);
  }

  /* ---------- Añadir ---------- */
  function elige(f) { var i = $('#fich'); i.accept = ACEPTA; i.value = ''; i.onchange = function () { if (i.files.length) f(Array.from(i.files)); }; i.click(); }
  function entra(fs) {
    var im = fs.filter(Extraer.esImagen), ot = fs.filter(function (f) { return !Extraer.esImagen(f); });
    ot.forEach(function (f) { if (/\.json$/i.test(f.name)) importa(f); else encola([f]); });
    if (im.length > 1) menu(im.length + ' capturas', [
      { i: 'hojas', t: 'Son del mismo artículo', s: 'Se unen en el orden en que las has elegido', f: function () { encola(im); } },
      { i: 'orden', t: 'Son del mismo artículo, por fecha', s: 'Se unen de la más antigua a la más reciente', f: function () { encola(im.slice().sort(function (a, b) { return a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'es', { numeric: true }); })); } },
      { i: 'copia', t: 'Son artículos distintos', f: function () { im.forEach(function (f) { encola([f]); }); } }
    ]); else if (im.length) encola(im);
  }
  $('#mas').onclick = function () {
    menu('Añadir', [
      { i: 'hojas', t: 'Documentos o capturas', s: 'PDF, Word, texto o imágenes', f: function () { elige(entra); } },
      { i: 'copia', t: 'Pegar un texto', f: function () { pide('Pegar un texto', '', true, 'Añadir', pegado); } }
    ]);
  };
  function pegado(t) { try { nuevo(Extraer.texto(t)); } catch (e) { avisa(e.message); } }

  var cola = Promise.resolve();
  function encola(fs, destino) {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    if (act && !destino) sal();
    var c = el('div', 'carga', '<div><b></b><span>En espera</span><div class="barra"><i style="width:0"></i></div></div>');
    $('b', c).textContent = destino ? destino.titulo : fs.length > 1 ? fs.length + ' capturas' : fs[0].name || 'Captura';
    $('#cargas').append(c); pinta();
    cola = cola.then(async function () {
      try {
        var r = await Extraer.archivos(fs, { avance: function (t, p) { $('span', c).textContent = t; $('i', c).style.width = Math.round(p * 100) + '%'; if (act) avisa(t); } });
        if (destino) {
          var t = '<h2>' + r.titulo.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</h2>\n';
          // En capturas sueltas el «título» puede ser solo el primer renglón: sigue como texto
          destino.html += '\n' + (Extraer.esImagen(fs[0]) && !/…$/.test(r.titulo) ? t.replace(/h2/g, 'p') : /…$/.test(r.titulo) ? '' : t) + r.html;
          destino.pal = cuenta(destino.html); await guarda(destino); if (act === destino) { var s = sitio(); $('#txt').innerHTML = destino.html; vuelve(s); } avisa('Páginas añadidas');
        } else await nuevo(r, fs);
        c.remove();
      } catch (e) {
        console.error(e); $('.barra', c).remove(); c.classList.add('mal'); $('span', c).textContent = e.message || 'No se ha podido leer.';
        var x = el('button', 'ic', ico('x')); x.setAttribute('aria-label', 'Quitar aviso'); x.onclick = function () { c.remove(); pinta(); }; c.append(x);
        if (act) avisa(e.message);
      }
      pinta();
    });
  }
  function cuenta(h) { return (Extraer.plano(h).match(/\S+/g) || []).length; }
  async function nuevo(r, fs) {
    var ya = vivos().find(function (a) { return a.html === r.html; });
    if (ya) { avisa('Ya tenías este artículo', 'Abrir', function () { location.hash = ya.id; }); return; }
    var a = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), titulo: r.titulo.slice(0, 300), html: r.html, tipo: r.tipo, fecha: Date.now(), pal: cuenta(r.html), leido: false, arch: false, pct: 0, pos: null };
    if (fs) {
      a.orig = { n: fs.length, ver: r.tipo === 'PDF' || Extraer.esImagen(fs[0]), pdf: r.tipo === 'PDF' };
      try { var ds = await Promise.all(fs.map(async function (f) { return { nombre: f.name, tipo: f.type, datos: await f.arrayBuffer() }; })); await op('orig', 'readwrite', function (s) { return s.put(ds, a.id); }); }
      catch (e) { delete a.orig; }           // sin sitio para el original: se guarda al menos el texto
    }
    await guarda(a); arts.push(a);
    if (filtro !== 'pend' || q) { filtro = 'pend'; cierraBusca(); }
    pinta(); avisa('Añadido: ' + (a.titulo.length > 40 ? a.titulo.slice(0, 40) + '…' : a.titulo), 'Leer', function () { location.hash = a.id; });
  }
  async function relee(a) {
    if (act) sal();
    var ds = await op('orig', 'readonly', function (s) { return s.get(a.id); }); if (!ds) return avisa('No se conserva el original');
    var c = el('div', 'carga', '<div><b></b><span>En espera</span><div class="barra"><i style="width:0"></i></div></div>'); $('b', c).textContent = a.titulo; $('#cargas').append(c);
    cola = cola.then(async function () {
      try {
        var r = await Extraer.archivos([new File([ds[0].datos], ds[0].nombre)], { ocr: true, avance: function (t, p) { $('span', c).textContent = t; $('i', c).style.width = p * 100 + '%'; } });
        var v = { titulo: a.titulo, html: a.html, pal: a.pal, pos: a.pos, pct: a.pct };
        Object.assign(a, { titulo: r.titulo, html: r.html, pal: cuenta(r.html), pos: null, pct: 0 }); await guarda(a);
        avisa('Texto leído de nuevo', 'Deshacer', function () { Object.assign(a, v); guarda(a); pinta(); });
      } catch (e) { avisa(e.message); }
      c.remove(); pinta();
    });
  }
  document.addEventListener('dragover', function (e) { if (Array.from(e.dataTransfer.types).indexOf('Files') >= 0) { e.preventDefault(); document.body.classList.add('arrastra'); } });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) document.body.classList.remove('arrastra'); });
  document.addEventListener('drop', function (e) { document.body.classList.remove('arrastra'); if (e.dataTransfer.files.length) { e.preventDefault(); entra(Array.from(e.dataTransfer.files)); } });
  document.addEventListener('paste', function (e) {
    if (editando || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    var fs = Array.from(e.clipboardData.files); if (fs.length) { e.preventDefault(); entra(fs); return; }
    var t = e.clipboardData.getData('text/plain'); if (t.trim().length > 80) { e.preventDefault(); pegado(t); }
  });

  /* ---------- Copia y paso entre dispositivos ---------- */
  async function exporta(l, nombre) {
    var d = { app: 'articulos', v: 1, arts: l.map(function (a) { var c = Object.assign({}, a); delete c.orig; return c; }) };
    var f = new File([JSON.stringify(d)], nombre.replace(/[^\p{L}\d ._-]/gu, '').trim().slice(0, 60) + '.json', { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    var u = URL.createObjectURL(f), x = el('a'); x.href = u; x.download = f.name; document.body.append(x); x.click(); x.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    avisa('Archivo descargado');
  }
  async function importa(f) {
    try {
      var d = JSON.parse(await f.text()); if (d.app !== 'articulos' || !Array.isArray(d.arts)) throw 0;
      var n = 0, m = 0;
      for (var i = 0; i < d.arts.length; i++) {
        var x = d.arts[i]; if (!x || !/^[a-z0-9]{6,30}$/.test(x.id) || typeof x.html !== 'string') continue;
        var h = Extraer.sanea(x.html), a = { id: x.id, titulo: String(x.titulo).slice(0, 300), html: h, tipo: String(x.tipo).slice(0, 20), fecha: +x.fecha || Date.now(), mod: +x.mod || 0, pal: cuenta(h), leido: !!x.leido, arch: !!x.arch, pct: +x.pct || 0, pos: x.pos && isFinite(x.pos.i) ? { i: +x.pos.i, f: +x.pos.f || 0 } : null };
        var y = arts.find(function (z) { return z.id === a.id; });
        if (y && !y.borrado) { if (a.mod > (y.mod || 0)) { Object.assign(y, a); await guarda(y, false); m++; } }
        else { if (y) arts.splice(arts.indexOf(y), 1); arts.push(a); await guarda(a, false); n++; }
      }
      pinta(); avisa(n || m ? [n && n + (n > 1 ? ' añadidos' : ' añadido'), m && m + (m > 1 ? ' actualizados' : ' actualizado')].filter(Boolean).join(', ') : 'Ya lo tenías todo');
    } catch (e) { avisa('Ese archivo no es una copia de Artículos'); }
  }

  /* ---------- Lectura ---------- */
  var ySal = 0, uY = 0, tP;
  function sitio() {           // primer párrafo visible, para no perder el sitio al cambiar la letra
    if (!act) return null; if (scrollY < 40) return null;
    var b = $('#txt').children, tope = 70;
    for (var i = 0; i < b.length; i++) { var r = b[i].getBoundingClientRect(); if (r.bottom > tope) return { i: i, f: Math.max(0, (tope - r.top) / r.height) }; }
    return null;
  }
  function vuelve(p) { if (!act) return; var e = p && $('#txt').children[p.i]; if (!e) { scrollTo(0, 0); return; } var r = e.getBoundingClientRect(); scrollTo(0, r.top + scrollY + p.f * r.height - 70); uY = scrollY; }
  function pct() { var h = document.documentElement.scrollHeight - innerHeight; return h > 0 ? Math.min(1, Math.max(0, scrollY / h)) : 1; }
  function pintaBotones() {
    $('#bLeido').setAttribute('aria-pressed', !!act.leido); $('#bLeido').setAttribute('aria-label', act.leido ? 'Marcar como no leído' : 'Marcar como leído');
    $('#fLeido').textContent = act.leido ? 'Marcar como no leído' : 'Marcar como leído'; $('#fArch').textContent = act.arch ? 'Sacar del archivo' : 'Archivar';
  }
  function abre(a) {
    if (!act) ySal = scrollY; act = a; $('#aviso').hidden = true;
    $('#tit').textContent = a.titulo; $('#txt').innerHTML = a.html; document.title = a.titulo;
    $('#dat').textContent = 'Añadido el ' + new Date(a.fecha).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + minutos(a);
    $('#lista').hidden = true; $('#lector').hidden = false; $('#barra').classList.remove('oculta'); pintaBotones(); vuelve(a.pos); alMover();
  }
  function guardaSitio() { if (!act || editando) return; clearTimeout(tP); var a = act; a.pos = sitio(); a.pct = pct(); guarda(a, false).catch(function () {}); }
  function cierra() {
    if (!act) return; if (editando) finEdita(); guardaSitio(); act = null; $('#original').hidden = true; $('#txt').innerHTML = ''; document.title = 'Artículos';
    $('#lector').hidden = true; $('#lista').hidden = false; pinta(); scrollTo(0, ySal);
  }
  function sal() { if (location.hash) { if (history.state === 'dentro') history.back(); else { history.replaceState(null, '', location.pathname); } } cierra(); }
  function ruta() {
    var a = vivos().find(function (x) { return x.id === location.hash.slice(1); });
    if (a) { if (act && act !== a) guardaSitio(); history.replaceState('dentro', ''); if (act !== a) abre(a); } else cierra();
  }
  function alMover() {
    if (!act) return; var y = scrollY; $('#avance').style.transform = 'scaleX(' + pct() + ')';
    if (y < 60 || y < uY - 6) $('#barra').classList.remove('oculta'); else if (y > uY + 6) $('#barra').classList.add('oculta');
    uY = y; clearTimeout(tP); tP = setTimeout(guardaSitio, 700);
  }
  addEventListener('scroll', alMover, { passive: true });
  addEventListener('hashchange', ruta); addEventListener('pagehide', guardaSitio); document.addEventListener('visibilitychange', function () { if (document.hidden) guardaSitio(); });
  var anc = innerWidth; addEventListener('resize', function () { if (act && innerWidth !== anc) { anc = innerWidth; vuelve(act.pos); } });   // al girar el iPad
  $('#txt').addEventListener('click', function () { if (!editando && !String(getSelection())) $('#barra').classList.toggle('oculta'); });
  $('#bAtras').onclick = sal; $('#bAjustes').onclick = function () { $('#dAjustes').showModal(); };
  $('#bLeido').onclick = function () { leido(act); }; $('#bOpc').onclick = function () { opciones(act, true); };
  $('#fLeido').onclick = function () { var a = act, v = !a.leido; leido(a); if (v) sal(); }; $('#fArch').onclick = function () { var a = act, v = !a.arch; archiva(a); if (v) sal(); };

  function edita() { editando = true; var t = $('#txt'); t.contentEditable = 'true'; $('#edita').hidden = false; $('#fin').hidden = true; try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {} avisa('Toca el texto para corregirlo'); }
  function finEdita() { editando = false; $('#txt').contentEditable = 'false'; $('#edita').hidden = true; $('#fin').hidden = false; }
  $('#eNo').onclick = function () { var p = sitio(); finEdita(); $('#txt').innerHTML = act.html; vuelve(p); };
  $('#eSi').onclick = function () { var p = sitio(), h = Extraer.sanea($('#txt').innerHTML); finEdita(); act.html = h; act.pal = cuenta(h); $('#txt').innerHTML = h; guarda(act); vuelve(p); avisa('Cambios guardados'); };
  $('#txt').addEventListener('paste', function (e) { if (editando) { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); } });

  /* ---------- Original ---------- */
  var urls = [], turno = 0;
  function cierraOrig() { turno++; $('#original').hidden = true; $('#original div').innerHTML = ''; urls.forEach(URL.revokeObjectURL); urls = []; document.body.style.overflow = ''; }
  $('#oX').onclick = cierraOrig;
  async function original(a) { var d = await op('orig', 'readonly', function (s) { return s.get(a.id); }); if (!d) avisa('No se conserva el original'); return d; }
  async function abreOriginal(a) { var d = await original(a); if (!d) return; var u = URL.createObjectURL(new Blob([d[0].datos], { type: d[0].tipo })), x = el('a'); x.href = u; x.download = d[0].nombre; x.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
  async function verOriginal(a) {
    var ds = await original(a); if (!ds) return;
    cierraOrig(); var yo = turno, c = $('#original div'); $('#original').hidden = false; $('#original').scrollTop = 0; document.body.style.overflow = 'hidden';
    if (!a.orig.pdf) { ds.forEach(function (d) { var i = el('img'); i.alt = d.nombre || ''; i.src = URL.createObjectURL(new Blob([d.datos], { type: d.tipo })); urls.push(i.src); c.append(i); }); return; }
    try {
      var pdf = await Extraer.abrePdf(ds[0].datos), p1 = (await pdf.getPage(1)).getViewport({ scale: 1 }), esc = Math.min(2.2, Math.min(innerWidth, 960) * Math.min(2, devicePixelRatio) / p1.width);
      var ob = new IntersectionObserver(function (es) {
        es.forEach(async function (e) {
          var h = e.target; if (!e.isIntersecting) { if (h.dataset.ya) { h.width = h.width; h.dataset.ya = ''; } return; } if (h.dataset.ya) return; h.dataset.ya = '1';
          var g = await Extraer.pagina(await pdf.getPage(+h.dataset.n), esc); if (yo !== turno) return; h.width = g.width; h.height = g.height; h.getContext('2d').drawImage(g, 0, 0); g.width = 0;
        });
      }, { root: $('#original'), rootMargin: '800px' });
      for (var n = 1; n <= pdf.numPages && yo === turno; n++) { var k = el('canvas'); k.width = Math.round(p1.width * esc); k.height = Math.round(p1.height * esc); k.dataset.n = n; c.append(k); ob.observe(k); }
    } catch (e) { cierraOrig(); avisa(e.message); }
  }
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#original').hidden) cierraOrig(); });

  /* ---------- Arranque ---------- */
  op('art', 'readonly', function (s) { return s.getAll(); }).then(function (l) {
    arts = (l || []).filter(function (a) { if (a.borrado) quita(a.id); return !a.borrado; }); pinta(); ruta();
  }).catch(function () { pinta(); avisa('Este navegador no deja guardar datos (¿navegación privada?)'); });
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
