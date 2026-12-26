/* ============================================================
   Extraer: saca el texto de PDF, Word (docx y doc), RTF, TXT y
   capturas, y recompone los párrafos (une los renglones cortados,
   quita guiones de final de línea, cabeceras y números de página).
   Todo ocurre en el dispositivo: nada se envía a ningún servidor.
   Uso: Extraer.archivos([File…], {avance, ocr}) → {titulo, html, tipo}
   ============================================================ */
(function () {
  'use strict';
  var BASE = new URL('./lib/', document.currentScript.src).href;

  /* ---------- Utilidades de texto ---------- */
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var LIG = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };
  function limpia(s) {
    return s.normalize('NFC').replace(/[\uf0b7\uf0a7\uf0d8]/g, '•').replace(/[\ue000-\uf8ff]/g, '').replace(/[ﬀ-ﬆ]/g, function (c) { return LIG[c]; })
      .replace(/[\u00a0\u2000-\u200a\u202f\t]/g, ' ').replace(/[\u200b\u200e\u200f\ufeff\u0000-\u0008\u000e-\u001f]/g, '');
  }
  var FIN = /[.!?…:;][»”"’')\]]*\s*(\d{1,3}|\*)?\s*$/;       // acaba frase
  var MINUS = /^[«“"'(¿¡\[]*\p{Ll}/u;                          // empieza en minúscula
  var VINETA = /^([•●▪■◦‣∙·]|[-–—*]\s|\(?\d{1,2}[.)]\s|[a-zA-Z]\)\s)/;
  var MARCA = /^[•●▪■◦‣∙·]\s*|^[-–—*]\s+/;
  function mediana(a) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }

  function carga(src) {
    return new Promise(function (ok, mal) {
      var s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = function () { s.remove(); mal(new Error('No se ha podido cargar una pieza de la web. Comprueba la conexión.')); };
      document.head.appendChild(s);
    });
  }

  /* ---------- HTML permitido ---------- */
  var MAPA = { H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', P: 'p', DIV: 'p', LI: 'li', BLOCKQUOTE: 'blockquote', B: 'b', STRONG: 'b', I: 'i', EM: 'i', SUP: 'sup' };
  var BLOQUE = /^(h2|h3|p|li|blockquote)$/;
  // Devuelve una lista plana de bloques <h2|h3|p|li|blockquote> con solo b, i y sup dentro
  function sanea(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html'), out = [], act = null;
    function abre(t) { cierra(); act = { t: t, h: '' }; }
    function cierra() { if (act && act.h.replace(/<[^>]+>/g, '').trim()) out.push(act); act = null; }
    function rec(n, enc) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          var s = limpia(c.data).replace(/\s+/g, ' ');
          if (!act) { if (!s.trim()) continue; act = { t: 'p', h: '' }; }
          act.h += enc.map(function (e) { return '<' + e + '>'; }).join('') + esc(s) + enc.slice().reverse().map(function (e) { return '</' + e + '>'; }).join('');
        } else if (c.nodeType === 1) {
          if (/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|MATH|HEAD|TITLE)$/i.test(c.tagName)) continue;
          var t = MAPA[c.tagName];
          if (c.tagName === 'BR') { var tt = act ? act.t : 'p'; abre(tt); }
          else if (/^(TR|TABLE)$/.test(c.tagName)) { abre('p'); rec(c, enc); cierra(); }
          else if (/^T[DH]$/.test(c.tagName)) { var q = c.querySelector('p'); if (!act) act = { t: 'p', h: '' }; else if (act.h) act.h += ' · '; if (q) act.h += esc(limpia(c.textContent).replace(/\s+/g, ' ').trim()); else rec(c, enc); }
          else if (t && BLOQUE.test(t)) {
            if (t === 'p' && act && act.t !== 'p' && !act.h) rec(c, enc);   // <li><p>…
            else { abre(t); rec(c, enc); cierra(); }
          } else rec(c, t && enc.indexOf(t) < 0 ? enc.concat(t) : enc);
        }
      }
    }
    rec(doc.body, []); cierra();
    out.forEach(function (b) { b.h = b.h.replace(/<\/(b|i|sup)>(\s*)<\1>/g, '$2').trim(); });
    return out;
  }
  function plano(h) { return h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }
  function aHtml(bl) { return bl.map(function (b) { return '<' + b.t + '>' + b.h + '</' + b.t + '>'; }).join('\n'); }

  /* ---------- Guiones de final de línea ---------- */
  function Guiones(texto) {
    var comp = new Set(), pal = new Set(), m, r = /\p{L}+(?:-\p{L}+)+/gu;
    while ((m = r.exec(texto))) comp.add(m[0].toLowerCase());
    (texto.match(/\p{L}{4,}/gu) || []).forEach(function (p) { pal.add(p.toLowerCase()); });
    // ¿El guion final se queda (franco-alemán) o era solo de corte de palabra?
    return function (a, b) {
      var x = (a.match(/(\p{L}+)[-\u00ad‐]$/u) || [])[1], y = (b.match(/^\p{L}+/u) || [])[0];
      if (!x || !y) return true;
      if (/[áéíóú]\p{L}+o$/u.test(x) && y.length > 3) return true;       // histórico-crítico
      if (comp.has((x + '-' + y).toLowerCase()) && !pal.has((x + y).toLowerCase())) return true;
      return !/^\p{Ll}/u.test(y);
    };
  }
  // Une dos trozos de HTML quitando el corte de renglón
  function une(a, b, queda) {
    var pa = plano(a).trimEnd(), pb = plano(b).trimStart();
    if (/\p{L}[-\u00ad‐]$/u.test(pa)) {
      if (queda(pa, pb)) return a.trimEnd() + b.trimStart();
      return a.trimEnd().replace(/[-\u00ad‐]((?:<\/\w+>)*)$/, '$1') + b.trimStart();
    }
    return a.trimEnd() + ' ' + b.trimStart();
  }
  function cierraHtml(h) {
    return h.replace(/<\/(b|i)>(\s*)<\1>/g, '$2').replace(/\u00ad/g, '').replace(/ {2,}/g, ' ').replace(/ ([,.;:!?)»”])/g, '$1').trim();
  }

  /* ---------- Texto con renglones cortados (Word, TXT, pegado) ---------- */
  function recompone(bl) {
    var largos = bl.filter(function (b) { return b.t === 'p'; }).map(function (b) { return plano(b.h).length; });
    if (!largos.length) return bl;
    var ord = largos.slice().sort(function (a, b) { return a - b; }), max = ord[Math.floor(ord.length * .9)];
    var ps = bl.filter(function (b) { return b.t === 'p' && plano(b.h).length > max * .7; });
    var sinFin = ps.filter(function (b) { return !FIN.test(plano(b.h)); }).length;
    var cortado = largos.length >= 4 && max >= 40 && max <= 130 && sinFin > ps.length * .45;
    var queda = Guiones(bl.map(function (b) { return plano(b.h); }).join('\n')), out = [];
    bl.forEach(function (b) {
      var a = out[out.length - 1], pb = plano(b.h);
      if (a && a.t === b.t && (b.t === 'p') && !VINETA.test(pb) && !b.nuevo) {
        var pa = plano(a.h), ult = a.ult, w = (pb.match(/^\S+/) || [''])[0].length;
        var guion = /\p{L}[-\u00ad]$/u.test(pa) && MINUS.test(pb);
        if (guion || (!FIN.test(pa) && MINUS.test(pb) && ult >= 45) || (cortado && ult + w + 1 > max * .88)) {
          a.h = une(a.h, b.h, queda); a.ult = pb.length; return;
        }
      }
      out.push({ t: b.t, h: b.h, ult: pb.length });
    });
    out.forEach(function (b) { b.h = cierraHtml(b.h); delete b.ult; });
    return out;
  }
  function vinetas(bl) {
    bl.forEach(function (b, i) {
      var p = plano(b.h), a = bl[i - 1], z = bl[i + 1];
      // Renglón suelto, sin punto final, entre párrafos completos: es un subtítulo
      if (b.t === 'p' && p.length < 75 && p.length > 3 && /^[«“"¿¡\d]*[\p{Lu}\d]/u.test(p) && !/[.,;:…]$/.test(p) && (!a || a.t === 'p' && FIN.test(plano(a.h))) && z && plano(z.h).length > 110) b.t = 'h3';
      if (b.t === 'p' && /^[•●▪■◦‣∙·]/.test(p)) { b.t = 'li'; b.h = b.h.replace(/^((?:<\w+>)*)[•●▪■◦‣∙·]\s*/, '$1'); }
      if (b.t === 'p' && p.length < 80 && /\p{Lu}{4}/u.test(p) && p === p.toUpperCase() && !/[.,;]$/.test(p)) b.t = 'h3';
    });
    return bl;
  }
  function deTexto(txt) {
    var lin = limpia(txt.replace(/\r\n?/g, '\n').replace(/[\u000b\u000c\u2028]/g, '\n')).split('\n');
    var bl = [], hueco = false, huecos = 0;
    lin.forEach(function (l) { if (!l.trim()) huecos++; });
    var dobles = huecos > lin.length * .4;    // una línea en blanco tras cada renglón: no separan párrafos
    lin.forEach(function (l) {
      if (!l.trim()) { hueco = true; return; }
      bl.push({ t: 'p', h: esc(l.trim()), nuevo: hueco && !dobles || /^( {2,})/.test(l) && bl.length > 0 && lin.length > 3 });
      hueco = false;
    });
    return vinetas(recompone(bl));
  }

  /* ---------- Renglones → párrafos (PDF y capturas) ---------- */
  // Renglón: {p, x0, x1, y, s, runs:[{s,b,i,sup}], ocr}
  function txt(l) { return l.runs.map(function (r) { return r.s; }).join(''); }

  function ordena(ls, clave) {          // orden de lectura, con columnas
    if (ls.length < 8) return fila(ls, clave);
    var min = Math.min.apply(null, ls.map(function (l) { return l.x0; })), max = Math.max.apply(null, ls.map(function (l) { return l.x1; })), an = max - min, mejor = null;
    for (var x = min + an * .22; x < max - an * .22; x += an / 160) {
      var iz = [], de = [], cr = 0;
      ls.forEach(function (l) { if (l.x1 <= x) iz.push(l); else if (l.x0 >= x) de.push(l); else cr++; });
      if (iz.length < 4 || de.length < 4 || cr > (iz.length + de.length) * .6) continue;
      var ov = Math.min(maxY(iz), maxY(de)) - Math.max(minY(iz), minY(de));
      if (ov < 3 * ls[0].s) continue;
      // la columna derecha ha de estar alineada, no ser restos de una tabla
      var pto = -cr * 3 + Math.min(iz.length, de.length) * .1;
      if (!mejor || pto > mejor.pto) mejor = { x: x, pto: pto };
    }
    if (!mejor) return fila(ls, clave);
    var out = [], I = [], D = [], n = 0;
    function suelta() {
      // firma o fecha a la derecha, por encima de las columnas: va primero
      var izq = D.length && Math.min.apply(null, D.map(function (l) { return l.x0; }));
      var arr = I.length ? D.filter(function (l) { return l.y < I[0].y - .8 * l.s && l.x0 > izq + 2 * l.s; }) : [];
      if (arr.length && arr.length <= 3 && arr.length < D.length) { D = D.filter(function (l) { return arr.indexOf(l) < 0; }); out = out.concat(fila(arr, clave + 'x')); }
      out = out.concat(ordena(I, clave + 'i'), ordena(D, clave + 'd')); I = []; D = []; }
    ls.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (l) {
      if (l.x1 <= mejor.x) I.push(l); else if (l.x0 >= mejor.x) D.push(l);
      else { suelta(); l.c = clave + 'x'; out.push(l); }
    });
    suelta();
    return out;
  }
  function minY(a) { return Math.min.apply(null, a.map(function (l) { return l.y; })); }
  function maxY(a) { return Math.max.apply(null, a.map(function (l) { return l.y; })); }
  function fila(ls, clave) {            // junta los trozos de un mismo renglón
    ls = ls.slice().sort(function (a, b) { return a.y - b.y; });
    var out = [];
    ls.forEach(function (l) {
      var g = out[out.length - 1];
      if (g && Math.abs(g[0].y - l.y) < .4 * Math.min(g[0].s, l.s)) g.push(l); else out.push([l]);
    });
    return out.map(function (g) {
      g.sort(function (a, b) { return a.x0 - b.x0; });
      var l = g[0];
      g.slice(1).forEach(function (m) { l.runs = l.runs.concat([{ s: ' ' }], m.runs); l.x1 = Math.max(l.x1, m.x1); l.s = Math.max(l.s, m.s); });
      l.c = clave; return l;
    });
  }

  function sinCabeceras(ls, pags, altos) {
    var cnt = {};
    function borde(l) { return l.y < altos[l.p] * .115 || l.y > altos[l.p] * .895; }
    function k(l) { return txt(l).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(); }
    ls.forEach(function (l) { if (borde(l)) { var c = k(l); (cnt[c] = cnt[c] || new Set()).add(l.p); } });
    var min = pags <= 3 ? 2 : 3, nums = ls.filter(function (l) { return borde(l) && /^[-–—\s|.·]*\d{1,4}[-–—\s|.·]*$/.test(txt(l)); });
    return ls.filter(function (l) {
      if (!borde(l)) return true;
      var t = txt(l).trim();
      // cabecera que comparte renglón con el número de página
      if (nums.some(function (n) { return n !== l && n.p === l.p && Math.abs(n.y - l.y) < 3; }) && t.length < 120) return false;
      if (/^[-–—\s|.·]*(p[áa]g(ina|\.)?\s*)?(\d{1,4}|[ivxl]{1,6})(\s*(de|\/|of)\s*\d+)?[-–—\s|.·]*$/i.test(t)) return false;
      return cnt[k(l)].size < min;
    });
  }

  function capitular(ls, cuerpo) {      // letra inicial grande
    ls.forEach(function (d) {
      if (d.s < cuerpo * 1.7 || !/^[«“"¿¡]?\p{Lu}$/u.test(txt(d).trim())) return;
      var al = ls.filter(function (l) { return l !== d && l.p === d.p && l.x0 >= d.x1 - 2 && l.x0 < d.x1 + cuerpo * 1.5 && l.y > d.y - d.s && l.y < d.y + cuerpo * .6; }).sort(function (a, b) { return a.y - b.y; });
      if (!al.length) return;
      al[0].runs = [{ s: txt(d).trim() }].concat(al[0].runs);
      al.forEach(function (l) { l.x0 = d.x0; }); d.fuera = true;
    });
    return ls.filter(function (l) { return !l.fuera; });
  }

  function parrafos(ls, pags, altos, esOcr) {
    ls = ls.filter(function (l) { return txt(l).trim(); });
    if (!ls.length) return { bl: [], notas: [] };
    ls = sinCabeceras(ls, pags, altos);
    var peso = {};
    ls.forEach(function (l) { var k = Math.round(l.s * 2) / 2; peso[k] = (peso[k] || 0) + txt(l).length; });
    var cuerpo = esOcr ? mediana(ls.map(function (l) { return l.s; })) : +Object.keys(peso).sort(function (a, b) { return peso[b] - peso[a]; })[0] || 10;
    var porPag = {}, out = [], notas = [];
    capitular(ls, cuerpo).forEach(function (l) { (porPag[l.p] = porPag[l.p] || []).push(l); });
    Object.keys(porPag).map(Number).sort(function (a, b) { return a - b; }).forEach(function (p) { out = out.concat(ordena(porPag[p], p + ':')); });
    ls = out;

    // Notas al pie: renglones pequeños al final de la página, aparte
    if (!esOcr) {
      var cols = {};
      ls.forEach(function (l) { (cols[l.c] = cols[l.c] || []).push(l); });
      Object.keys(cols).forEach(function (c) {
        var g = cols[c], i = g.length;
        while (i > 0 && g[i - 1].s <= cuerpo * .9 && g[i - 1].y > altos[g[i - 1].p] * .35) i--;
        while (i < g.length && !/^\s*(\d{1,3}|\*|†|\[\d+\])/.test(txt(g[i]))) i++;
        if (i > 0 || pags > 1) g.slice(i).forEach(function (l) { l.nota = true; });
      });
    }

    // Márgenes de cada columna y separación habitual entre renglones
    var lim = {}, saltos = [];
    ls.forEach(function (l) { if (!l.nota) (lim[l.c] = lim[l.c] || []).push(l); });
    Object.keys(lim).forEach(function (c) {
      var g = lim[c], n = {}, x1 = g.map(function (l) { return l.x1; }).sort(function (a, b) { return a - b; });
      g.forEach(function (l) { var k = Math.round(l.x0 / (cuerpo * .35)); n[k] = (n[k] || 0) + 1; });
      var iz = +Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a - b; })[0] * cuerpo * .35;
      lim[c] = [iz, x1[Math.min(x1.length - 1, Math.floor(x1.length * .95))]];
    });
    for (var i = 1; i < ls.length; i++) {
      var a = ls[i - 1], b = ls[i], d = b.y - a.y;
      if (a.c === b.c && d > 0 && Math.abs(a.s - b.s) < .15 * cuerpo && d < 3.2 * cuerpo) saltos.push(d);
    }
    var paso = mediana(saltos) || cuerpo * 1.25, tol = esOcr ? .32 : .1;

    function corta(a, b) {
      var ta = txt(a).trim(), tb = txt(b).trim(), otra = a.c !== b.c, A = lim[a.c] || [a.x0, a.x1], B = lim[b.c] || [b.x0, b.x1];
      var fin = FIN.test(ta), min = MINUS.test(tb), guion = /\p{L}[-\u00ad]$/u.test(ta);
      if (guion && min) return false;
      if (Math.abs(a.s - b.s) > tol * Math.max(a.s, b.s)) return !(esOcr && min && !fin);
      var na = negrita(a), nb = negrita(b);
      if (na !== nb && !min && !/[,(]$/.test(ta)) return true;
      if (VINETA.test(tb) && (fin || /^[•●▪■◦‣]/.test(tb))) return true;
      if (!otra) {
        var d = b.y - a.y, lz = paso * Math.max(1, a.s / cuerpo);
        if (d > lz * 1.38 && !(min && !fin && d < lz * 2.4)) return true;
      }
      if (min && !fin) return false;
      var w = (tb.match(/^\S+/) || [''])[0].length, corto = a.x1 + (w + 1) * .5 * a.s < A[1] - .6 * a.s;
      if (corto) return true;
      var sa = a.x0 - A[0] > .7 * cuerpo, sb = b.x0 - B[0] > .7 * cuerpo;
      return sb && !sa && fin;
    }
    function negrita(l) { return l.runs.every(function (r) { return r.b || !r.s.trim(); }); }
    function hl(l) {
      return l.runs.map(function (r) {
        var h = esc(r.s); if (!r.s.trim()) return h;
        if (r.sup) h = '<sup>' + h.trim() + '</sup>' + (/\s$/.test(r.s) ? ' ' : ''); if (r.i) h = '<i>' + h + '</i>'; if (r.b) h = '<b>' + h + '</b>'; return h;
      }).join('');
    }
    var queda = Guiones(ls.map(txt).join('\n'));
    function junta(xs, esNota) {
      var ps = [], ant = null;
      xs.forEach(function (l) {
        var nuevo = !ant || (esNota ? /^\s*(\d{1,3}|\*|†|\[\d+\])/.test(txt(l)) && l.x0 <= ant.x0 + cuerpo * 1.5 && !(/^\s*\d+[^\s.]/.test(txt(l)) && !l.runs[0].sup && !FIN.test(txt(ant))) : corta(ant, l));
        if (nuevo) ps.push({ h: hl(l), ls: [l] });
        else { var q = ps[ps.length - 1]; q.h = une(q.h, hl(l), queda); q.ls.push(l); }
        ant = l;
      });
      return ps;
    }
    var todaNegra = ls.filter(negrita).length > ls.length * .5;
    var bl = junta(ls.filter(function (l) { return !l.nota; })).map(function (q) {
      var h = cierraHtml(q.h), t = plano(h), s = mediana(q.ls.map(function (l) { return l.s; })), ti = 'p';
      var letras = (t.match(/\p{L}/gu) || []).length;
      if (s > cuerpo * (esOcr ? 1.35 : 1.14) && t.length < 220 && letras > 1) ti = 'h2';
      else if (letras > 2 && t.length < 130 && !/[.,;:]$/.test(t) && (!todaNegra && q.ls.every(negrita) || letras > 3 && t === t.toUpperCase() && t.length < 90)) ti = 'h3';
      if (ti !== 'p') h = h.replace(/<\/?b>/g, '');
      return { t: ti, h: h, s: s };
    });
    return { bl: vinetas(bl), notas: junta(ls.filter(function (l) { return l.nota; }), true).map(function (q) { return { t: 'p', h: cierraHtml(q.h) }; }) };
  }

  /* ---------- PDF ---------- */
  var pdfjs;
  async function abrePdf(buf) {
    if (!pdfjs) { pdfjs = await import(BASE + 'pdf/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'pdf/pdf.worker.min.mjs'; }
    try {
      return await pdfjs.getDocument({ data: buf.slice(0), isEvalSupported: false, standardFontDataUrl: BASE + 'pdf/fonts/' }).promise;
    } catch (e) {
      if (e && e.name === 'PasswordException') throw new Error('El PDF está protegido con contraseña.');
      throw new Error('No se puede abrir este PDF: parece dañado.');
    }
  }
  async function pagina(pag, escala) {
    var vp = pag.getViewport({ scale: escala }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return c;
  }
  async function renglonesPdf(pag, n) {
    var vp = pag.getViewport({ scale: 1 }), fuentes = {}, tc;
    try { await pag.getOperatorList(); } catch (e) {}      // carga los nombres de las fuentes
    tc = await pag.getTextContent();
    function fu(id) {
      if (!(id in fuentes)) {
        var nm = ''; try { nm = pag.commonObjs.get(id).name || ''; } catch (e) {}
        fuentes[id] = { b: /bold|black|heavy|semibold|negrita|[-,]bd/i.test(nm), i: /ital|obliq/i.test(nm) };
      }
      return fuentes[id];
    }
    var ls = [], l = null;
    tc.items.forEach(function (it) {
      if (it.str === undefined) return;
      var m = pdfjs.Util.transform(vp.transform, it.transform), s = Math.hypot(m[2], m[3]), x = m[4], y = m[5];
      if (!it.str) { return; }
      if (Math.abs(Math.atan2(m[1], m[0])) > .1) return;    // marcas de agua y textos girados
      var str = limpia(it.str), f = fu(it.fontName), esp = !str.trim();
      if (esp) { if (l && x < l.x1 + 1.6 * l.s && Math.abs(y - l.y) < 1) { if (it.width < 1.6 * l.s && !/\s$/.test(l.runs[l.runs.length - 1].s)) l.runs[l.runs.length - 1].s += ' '; } return; }
      var igual = l && Math.abs(y - l.y) < .5 * Math.max(s, l.s) && x > l.x1 - .6 * l.s && x - l.x1 < 1.7 * Math.max(s, l.s) && Math.max(s, l.s) < 1.75 * Math.min(s, l.s);
      if (!igual) { l = { p: n, x0: x, x1: x, y: y, s: s, runs: [] }; ls.push(l); }
      var u = l.runs[l.runs.length - 1], sup = false;
      if (igual) {
        if (s < l.s * .82 && y < l.y - .12 * l.s && str.trim().length < 5) sup = true;
        else if (l.s < s * .82 && l.runs.length === 1 && l.y < y) { u.sup = u.s.trim().length < 5; l.s = s; l.y = y; }
        if (x - l.x1 > .17 * s && !sup && !/\s$/.test(u.s) && !/^\s/.test(str)) u.s += ' ';
      }
      if (u && u.b === f.b && u.i === f.i && !u.sup && !sup) u.s += str; else l.runs.push({ s: str, b: f.b, i: f.i, sup: sup });
      l.x1 = Math.max(l.x1, x + it.width);
    });
    return { ls: ls, alto: vp.height, ancho: vp.width };
  }
  async function dePdf(buf, op) {
    var pdf = await abrePdf(buf), ls = [], altos = {}, conOcr = 0, meta = '';
    try { meta = ((await pdf.getMetadata()).info.Title || '').trim(); } catch (e) {}
    for (var n = 1; n <= pdf.numPages; n++) {
      op.avance('Leyendo página ' + n + ' de ' + pdf.numPages, (n - 1) / pdf.numPages);
      var pag = await pdf.getPage(n), r = await renglonesPdf(pag, n);
      altos[n] = r.alto;
      if (op.ocr || r.ls.map(txt).join('').replace(/\s/g, '').length < 40) {   // página escaneada
        var esc_ = Math.min(3, 2000 / r.ancho), c = await pagina(pag, esc_), o = await ocr(c, n);
        if (o.length || op.ocr) { conOcr++; r.ls = o.map(function (l) { l.x0 /= esc_; l.x1 /= esc_; l.y /= esc_; l.s /= esc_; return l; }); }
        c.width = c.height = 0;
      }
      ls = ls.concat(r.ls); pag.cleanup();
    }
    var R = parrafos(ls, pdf.numPages, altos, conOcr > pdf.numPages / 2);
    var res = { bl: R.bl, notas: R.notas, meta: meta, tipo: 'PDF' };
    pdf.destroy();
    return res;
  }

  /* ---------- Capturas (reconocimiento de texto) ---------- */
  var motor, fin;
  async function ocr(lienzo, n) {
    clearTimeout(fin);
    if (!motor) {
      if (!window.Tesseract) await carga(BASE + 'ocr/tesseract.min.js');
      motor = Tesseract.createWorker('spa', 1, { workerPath: BASE + 'ocr/worker.min.js', corePath: BASE + 'ocr', langPath: BASE + 'ocr', workerBlobURL: false, gzip: true });
      motor.catch(function () { motor = null; });
    }
    var w = await motor, d = (await w.recognize(lienzo, { rotateAuto: false }, { blocks: true, text: false })).data, ls = [];
    fin = setTimeout(function () { var m = motor; motor = null; m.then(function (w) { w.terminate(); }); }, 30000);   // libera memoria
    (d.blocks || []).forEach(function (b) {
      b.paragraphs.forEach(function (p) {
        p.lines.forEach(function (l) {
          var t = limpia(l.text).replace(/\s+/g, ' ').trim().replace(/[|¦]/g, '').trim(), L = (t.match(/\p{L}/gu) || []).length;
          if (l.confidence < 45 || !/[\p{L}\d]/u.test(t) || (L < 3 && !/^\W*\d+[.)]?\W*$/.test(t)) || L < t.replace(/[\s\d]/g, '').length * .5) return;
          var ra = l.rowAttributes || {}, alto = l.bbox.y1 - l.bbox.y0, h = ra.rowHeight || ra.row_height || alto;
          ls.push({ p: n, x0: l.bbox.x0, x1: l.bbox.x1, y: l.bbox.y0 + alto / 2, s: h * .8, runs: [{ s: t }], ocr: true });
        });
      });
    });
    return ls;
  }
  async function lienzoDe(file) {
    var url = URL.createObjectURL(file), im = new Image();
    try { im.src = url; await im.decode(); } catch (e) { throw new Error('No se puede abrir la imagen «' + (file.name || '') + '».'); } finally { setTimeout(function () { URL.revokeObjectURL(url); }, 1000); }
    var W = im.naturalWidth, H = im.naturalHeight, trozos = [];
    var k = W < 1500 ? Math.min(2.5, 1500 / W) : Math.min(1, 2200 / W), alto = Math.floor(3200 / k);
    // Las capturas muy largas se leen por trozos, con solape
    for (var y = 0; y < H; y += alto - Math.round(260 / k)) {
      var h = Math.min(alto, H - y), c = document.createElement('canvas');
      c.width = Math.round(W * k); c.height = Math.round(h * k);
      var g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, y, W, h, 0, 0, c.width, c.height);
      var m = document.createElement('canvas'); m.width = m.height = 32;
      var mg = m.getContext('2d'); mg.drawImage(c, 0, 0, 32, 32);
      var px = mg.getImageData(0, 0, 32, 32).data, br = 0; for (var i = 0; i < px.length; i += 4) br += px[i] * .3 + px[i + 1] * .6 + px[i + 2] * .1;
      if (br / 1024 < 110) {            // fondo oscuro: se invierte
        var D = g.getImageData(0, 0, c.width, c.height), q = D.data;
        for (i = 0; i < q.length; i += 4) { q[i] = 255 - q[i]; q[i + 1] = 255 - q[i + 1]; q[i + 2] = 255 - q[i + 2]; }
        g.putImageData(D, 0, 0);
      }
      trozos.push(c);
      if (y + h >= H) break;
    }
    return trozos;
  }
  function parecido(a, b) {
    a = a.toLowerCase().replace(/[^\p{L}\d]/gu, ''); b = b.toLowerCase().replace(/[^\p{L}\d]/gu, '');
    if (a === b) return 1; if (a.length < 4 || b.length < 4) return 0;
    var s = new Map(), n = 0, i, g;
    for (i = 0; i < a.length - 1; i++) { g = a.substr(i, 2); s.set(g, (s.get(g) || 0) + 1); }
    for (i = 0; i < b.length - 1; i++) { g = b.substr(i, 2); if (s.get(g) > 0) { n++; s.set(g, s.get(g) - 1); } }
    return 2 * n / (a.length + b.length - 2);
  }
  // Quita lo que se repite entre el final de una captura y el principio de la siguiente
  function solape(a, b) {
    for (var k = Math.min(90, a.length, b.length); k >= 1; k--)
      for (var fa = 0; fa <= 4 && k + fa <= a.length; fa++)
        for (var fb = 0; fb <= 4 && k + fb <= b.length; fb++) {
          var ok = 0, let_ = 0, max = k - Math.ceil(k * .85);
          for (var i = 0; i < k && i - ok <= max; i++) { var x = txt(a[a.length - fa - k + i]), y = txt(b[fb + i]); if (parecido(x, y) > .78) ok++; let_ += y.length; }
          if (ok >= Math.ceil(k * .85) && let_ > 28) return [a.slice(0, a.length - fa), b.slice(fb + k)];
        }
    return [a, b];
  }
  async function deImagenes(files, op) {
    var todo = [], altos = {}, n = 0;
    for (var i = 0; i < files.length; i++) {
      op.avance(files.length > 1 ? 'Reconociendo captura ' + (i + 1) + ' de ' + files.length : 'Reconociendo el texto', i / files.length);
      var ts = await lienzoDe(files[i]);
      for (var j = 0; j < ts.length; j++) {
        n++; altos[n] = ts[j].height * 1;
        var ls = await ocr(ts[j], n), H = ts[j].height, W = ts[j].width;
        // hora y batería de la barra del teléfono, y dirección de la web
        ls = ls.filter(function (l) { var t = txt(l); return !(l.y < H * .07 && (/^\W*\d{1,2}[:.]\d{2}\b/.test(t) || t.length < 12)) && !(t.length < 45 && /^\W*(https?:|www\.)?[\w.-]+\.(com|es|org|net|va|it)\W{0,4}\w{0,2}\W*$/i.test(t)); });
        ls = ordena(ls, n + ':');
        var r = solape(todo, ls); todo = r[0].concat(r[1]); ts[j].width = ts[j].height = 0;
      }
    }
    for (var q in altos) altos[q] = 1e9;              // en capturas no hay márgenes de página
    todo.forEach(function (l) { l.y += 1.2e8; });
    var R = parrafos(todo, n, altos, true);
    return { bl: R.bl, notas: [], tipo: files.length > 1 ? 'Capturas' : 'Captura' };
  }

  /* ---------- Word ---------- */
  async function deDocx(buf) {
    if (!window.mammoth) await carga(BASE + 'mammoth.browser.min.js');
    var r;
    try { r = await mammoth.convertToHtml({ arrayBuffer: buf }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Título'] => h1:fresh"], convertImage: mammoth.images.imgElement(function () { return Promise.resolve({ src: '' }); }) }); }
    catch (e) { throw new Error('No se puede abrir este documento de Word: parece dañado.'); }
    var doc = new DOMParser().parseFromString(r.value, 'text/html'), notas = [];
    doc.querySelectorAll('li[id*="footnote-"], li[id*="endnote-"]').forEach(function (li, i) {
      li.querySelectorAll('a[href^="#"]').forEach(function (a) { a.remove(); });
      notas.push({ t: 'p', h: '<sup>' + (i + 1) + '</sup> ' + sanea(li.innerHTML).map(function (b) { return b.h; }).join(' ') });
    });
    doc.querySelectorAll('li[id*="footnote-"], li[id*="endnote-"]').forEach(function (li) { li.remove(); });
    doc.querySelectorAll('sup a').forEach(function (a) { a.textContent = a.textContent.replace(/[\[\]]/g, ''); });
    var bl = recompone(sanea(doc.body.innerHTML));
    bl.forEach(function (b) {           // párrafo corto todo en negrita: es un título
      var t = plano(b.h); if (b.t === 'p' && t.length < 130 && /^<b>/.test(b.h) && !b.h.replace(/<b>.*?<\/b>/g, '').trim() && !/[.,;:]$/.test(t)) { b.t = 'h3'; }
      if (/^h/.test(b.t)) b.h = b.h.replace(/<\/?b>/g, '');
    });
    return { bl: vinetas(bl), notas: notas, tipo: 'Word' };
  }

  // Word 97-2003: contenedor OLE + tabla de trozos de texto
  function deDoc(buf) {
    var v = new DataView(buf), u8 = new Uint8Array(buf), mal = new Error('No se puede leer este .doc. Ábrelo en Word o Pages, guárdalo como .docx o PDF y vuelve a cargarlo.');
    try {
      var ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), dir = v.getUint32(48, true), corte = v.getUint32(56, true), miniIni = v.getUint32(60, true);
      var sec = function (n) { return (n + 1) * ss; }, difat = [], i, x, MAX = 0xFFFFFFFA;
      for (i = 0; i < 109; i++) { x = v.getUint32(76 + i * 4, true); if (x < MAX) difat.push(x); }
      var ds = v.getUint32(68, true), guard = 0;
      while (ds < MAX && guard++ < 1000) { for (i = 0; i < ss / 4 - 1; i++) { x = v.getUint32(sec(ds) + i * 4, true); if (x < MAX) difat.push(x); } ds = v.getUint32(sec(ds) + ss - 4, true); }
      var sig = function (n) { var f = difat[Math.floor(n / (ss / 4))]; return v.getUint32(sec(f) + (n % (ss / 4)) * 4, true); };
      var cadena = function (n, tam) {
        var tr = [], vis = 0; while (n < MAX && vis++ < buf.byteLength / ss + 2) { tr.push(u8.subarray(sec(n), sec(n) + ss)); n = sig(n); }
        var o = new Uint8Array(tr.reduce(function (a, t) { return a + t.length; }, 0)), p = 0; tr.forEach(function (t) { o.set(t, p); p += t.length; });
        return tam === undefined ? o : o.subarray(0, tam);
      };
      var D = cadena(dir), dv = new DataView(D.buffer), ent = {}, raiz;
      for (i = 0; i + 128 <= D.length; i += 128) {
        var ln = dv.getUint16(i + 64, true), nm = ''; for (var j = 0; j < ln - 2; j += 2) nm += String.fromCharCode(dv.getUint16(i + j, true));
        var e = { ini: dv.getUint32(i + 116, true), tam: dv.getUint32(i + 120, true) }; if (D[i + 66] === 5) raiz = e; else if (nm) ent[nm] = ent[nm] || e;
      }
      var flujo = function (e) {
        if (e.tam >= corte) return cadena(e.ini, e.tam);
        var mini = cadena(raiz.ini), mf = cadena(miniIni), mv = new DataView(mf.buffer), o = new Uint8Array(e.tam + ms), p = 0, n = e.ini;
        while (n < MAX && p < e.tam) { o.set(mini.subarray(n * ms, n * ms + ms), p); p += ms; n = mv.getUint32(n * 4, true); }
        return o.subarray(0, e.tam);
      };
      var W = flujo(ent.WordDocument), w = new DataView(W.buffer, W.byteOffset, W.byteLength), fl = w.getUint16(10, true);
      if (fl & 0x100) throw new Error('El documento de Word está protegido con contraseña.');
      var T = flujo(ent[fl & 0x200 ? '1Table' : '0Table']), t = new DataView(T.buffer, T.byteOffset, T.byteLength);
      var cuerpo = w.getUint32(0x4C, true), pie = w.getUint32(0x50, true), p = w.getUint32(0x1A2, true), finC = p + w.getUint32(0x1A6, true);
      while (p < finC && T[p] === 1) p += 3 + t.getUint16(p + 1, true);
      if (T[p] !== 2) throw mal;
      var lcb = t.getUint32(p + 1, true), n = (lcb - 4) / 12, b0 = p + 5, s = '', cp = new TextDecoder('windows-1252'), u16 = new TextDecoder('utf-16le');
      for (i = 0; i < n; i++) {
        var c0 = t.getUint32(b0 + i * 4, true), c1 = t.getUint32(b0 + i * 4 + 4, true), fc = t.getUint32(b0 + (n + 1) * 4 + i * 8 + 2, true);
        if (fc & 0x40000000) { fc = (fc & 0x3FFFFFFF) / 2; s += cp.decode(W.subarray(fc, fc + c1 - c0)); } else s += u16.decode(W.subarray(fc, fc + (c1 - c0) * 2));
      }
      var pule = function (s) {
        var r = '', prof = []; for (var k = 0; k < s.length; k++) { var c = s.charCodeAt(k); if (c === 0x13) prof.push(1); else if (c === 0x14) { if (prof.length) prof[prof.length - 1] = 0; } else if (c === 0x15) prof.pop(); else if (prof.indexOf(1) < 0) r += c === 7 ? '\r' : c === 0x1e ? '-' : c === 0x1f || c === 2 || c === 1 || c === 8 || c === 5 ? '' : s[k]; }
        return r;
      };
      var bl = deTexto(pule(s.slice(0, cuerpo))), notas = pule(s.slice(cuerpo, cuerpo + pie)).split('\r').filter(function (x) { return x.trim(); }).map(function (x, i) { return { t: 'p', h: '<sup>' + (i + 1) + '</sup> ' + esc(limpia(x).trim()) }; });
      return { bl: bl, notas: notas, tipo: 'Word' };
    } catch (e) { throw /contraseña/.test(e.message) ? e : mal; }
  }

  function deRtf(s) {
    var out = '', pila = [], fuera = false, uc = 1, salta = 0, dec = new TextDecoder('windows-1252'), m;
    var re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
    while ((m = re.exec(s))) {
      if (m[5] === '{') pila.push([fuera, uc]);
      else if (m[5] === '}') { var q = pila.pop() || [false, 1]; fuera = q[0]; uc = q[1]; }
      else if (m[1]) {
        var c = m[1];
        if (/^(fonttbl|colortbl|stylesheet|info|pict|header\w?|footer\w?|themedata|datastore|listtable|listoverridetable|latentstyles|generator|fldinst|xmlnstbl|rsidtbl)$/.test(c)) fuera = true;
        else if (c === 'uc') uc = +m[2];
        else if (fuera) continue;
        else if (c === 'par' || c === 'line' || c === 'row' || c === 'sect' || c === 'page') out += '\n';
        else if (c === 'tab') out += ' ';
        else if (c === 'u') { out += String.fromCharCode((+m[2] + 65536) % 65536); salta = uc; }
        else { var e = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•' }[c]; if (e) out += e; }
      } else if (m[3]) { if (salta) salta--; else if (!fuera) out += dec.decode(new Uint8Array([parseInt(m[3], 16)])); }
      else if (m[4]) { if (m[4] === '*') fuera = true; else if (!fuera) out += m[4] === '~' ? ' ' : m[4] === '_' ? '-' : m[4] === '-' ? '' : m[4] === '\n' ? '\n' : m[4]; }
      else if (m[6] && !fuera) { var x = m[6]; if (salta) { var k = Math.min(salta, x.length); x = x.slice(k); salta -= k; } out += x; }
    }
    return out;
  }

  /* ---------- Entrada común ---------- */
  function tituloDe(r, nombre) {
    var bl = r.bl, ini = bl.slice(0, 12), hs = ini.filter(function (b) { return b.t === 'h2' && plano(b.h).length > 5; }), h = null;
    hs.forEach(function (b) { if (!h || (b.s || 0) > (h.s || 0) * 1.05) h = b; });
    if (!h && ini[0] && /^h/.test(ini[0].t)) h = ini[0];
    var meta = r.meta || '', buena = meta.length > 8 && !/^(microsoft|untitled|sin t[ií]tulo|documento?\d*)|\.(docx?|pdf|indd|qxd?)$|_/i.test(meta);
    if (h) { var t = plano(h.h).trim(); var i = bl.indexOf(h); if (i === 0) bl.splice(0, 1); return t; }
    if (buena) return meta;
    if (bl[0] && plano(bl[0].h).length < 110 && bl.length > 1 && !/[.,;:]$/.test(plano(bl[0].h))) return plano(bl.shift().h);
    var nm = (nombre || '').replace(/\.\w{2,5}$/, '').replace(/[_]+/g, ' ').trim();
    if (nm && !/^(img|image|imagen|captura|screenshot|photo|foto|scan)?[\s\d.\-:a]*$/i.test(nm) && !/^[0-9a-f-]{20,}$/i.test(nm) && !/^(IMG|captura|screenshot)/i.test(nm)) return nm;
    var p = bl[0] ? plano(bl[0].h) : ''; return p ? p.split(/\s+/).slice(0, 9).join(' ') + (p.split(/\s+/).length > 9 ? '…' : '') : 'Sin título';
  }
  function remata(r, nombre) {
    if (!r.bl.length) throw new Error('No he encontrado texto en este archivo.');
    var t = tituloDe(r, nombre), bl = r.bl;
    if (r.notas && r.notas.length) bl = bl.concat([{ t: 'h3', h: 'Notas' }], r.notas);
    return { titulo: t, html: aHtml(bl), tipo: r.tipo };
  }
  function esImagen(f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(f.name || ''); }
  async function archivos(fs, op) {
    op = op || {}; op.avance = op.avance || function () {};
    op.avance('Preparando', 0);
    if (esImagen(fs[0])) return remata(await deImagenes(fs, op), fs[0].name);
    var f = fs[0], buf = await f.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)), cab = '', r;
    for (var i = 0; i < b.length; i++) cab += String.fromCharCode(b[i]);
    if (cab.indexOf('%PDF') >= 0) r = await dePdf(buf, op);
    else if (/^PK/.test(cab)) {
      if (!/\.(docx|docm|dotx)$/i.test(f.name) && !/wordprocessingml/.test(f.type)) throw new Error('Este tipo de archivo no lo sé leer. Expórtalo como PDF o Word.');
      r = await deDocx(buf);
    } else if (/^\xd0\xcf\x11\xe0/.test(cab)) r = deDoc(buf);
    else {
      var s = new TextDecoder('utf-8').decode(buf); if (/\ufffd/.test(s)) s = new TextDecoder('windows-1252').decode(buf);
      if (/^\s*\{\\rtf/.test(s)) r = { bl: deTexto(deRtf(s)), tipo: 'Word' };
      else if (/^\s*(<!doctype html|<html|<\?xml[^>]*>\s*<html)/i.test(s)) r = { bl: recompone(sanea(s)), tipo: 'Web' };
      else if (/\u0000/.test(s.slice(0, 2000))) throw new Error('Este tipo de archivo no lo sé leer. Expórtalo como PDF o Word.');
      else r = { bl: deTexto(s), tipo: 'Texto' };
    }
    return remata(r, f.name);
  }

  window.Extraer = {
    archivos: archivos, esImagen: esImagen,
    texto: function (s) { return remata({ bl: deTexto(s), tipo: 'Texto' }); },
    sanea: function (h) { return aHtml(sanea(h)); }, plano: function (h) { return plano(h.replace(/<\/(p|h2|h3|li|blockquote)>\s*/g, '\n\n')).trim(); },
    abrePdf: abrePdf, pagina: pagina
  };
})();
