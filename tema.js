/* ============================================================
   Modo día / noche común a HerramientaSacerdotal y Certificados.
   La elección se guarda en una cookie de todo el dominio
   herramientasacerdotal.es (y en este navegador), así que vale
   igual en los dos portales. Por defecto: noche.
   Uso: <html> recibe data-tema="claro" | "oscuro";
        HSTema.cambiar() alterna; evento «hs-tema» al cambiar.
   ============================================================ */
(function () {
  var K = 'hs-tema';
  function leer() {
    var m = document.cookie.match(/(?:^|;\s*)hs-tema=(claro|oscuro)/);
    if (m) return m[1];
    try { var v = localStorage.getItem(K); if (v === 'claro' || v === 'oscuro') return v; } catch (e) {}
    return null;
  }
  function aplicar(t) {
    var r = document.documentElement;
    r.setAttribute('data-tema', t);
    r.style.colorScheme = t === 'claro' ? 'light' : 'dark';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'claro' ? '#F6F0E7' : '#171310');
  }
  function guardar(t) {
    var dom = /(^|\.)herramientasacerdotal\.es$/.test(location.hostname) ? '; domain=.herramientasacerdotal.es' : '';
    document.cookie = 'hs-tema=' + t + '; path=/; max-age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '') + dom;
    try { localStorage.setItem(K, t); } catch (e) {}
  }
  function avisar(t) { try { document.dispatchEvent(new CustomEvent('hs-tema', { detail: t })); } catch (e) {} }
  aplicar(leer() || 'oscuro');
  window.HSTema = {
    actual: function () { return document.documentElement.getAttribute('data-tema') || 'oscuro'; },
    poner: function (t) { aplicar(t); guardar(t); avisar(t); return t; },
    cambiar: function () { return this.poner(this.actual() === 'claro' ? 'oscuro' : 'claro'); }
  };
  // Si se cambió en el otro portal (u otra pestaña), se aplica al volver
  function revisar() { var t = leer(); if (t && t !== window.HSTema.actual()) { aplicar(t); avisar(t); } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) revisar(); });
  window.addEventListener('pageshow', revisar);
  window.addEventListener('storage', function (e) { if (e.key === K) revisar(); });

  // Botón ☾/☀ flotante en todas las páginas que no tengan ya el suyo.
  // Para no ponerlo en una página: <html data-tema-sin-boton>.
  // Para meterlo en una barra de la página en vez de flotante: data-tema-boton-aqui en esa barra.
  function ponerBoton() {
    if (document.documentElement.hasAttribute('data-tema-sin-boton')) return;
    if (document.querySelector('.modo, #temaBtn, .hs-modo')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'hs-modo';
    b.title = 'Modo día / noche';
    b.setAttribute('aria-label', 'Cambiar entre modo día y modo noche');
    var a = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    b.innerHTML = '<svg class="luna" ' + a + '><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
      '<svg class="sol" ' + a + '><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    b.addEventListener('click', function () { window.HSTema.cambiar(); });
    var sitio = document.querySelector('[data-tema-boton-aqui]');
    if (sitio) { b.className += ' en-linea'; sitio.appendChild(b); }
    else document.body.appendChild(b);
  }
  if (document.body) ponerBoton(); else document.addEventListener('DOMContentLoaded', ponerBoton);
})();
