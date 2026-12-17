/* Shared HTML escaping for every page that builds markup from strings.
 *
 * Any value that did not come from this repository (API responses, DNS
 * records, HTTP headers, pasted tokens, localStorage, URL params, device
 * names) must pass through esc() before it is joined into an HTML string,
 * or be set with textContent instead.
 *
 *   el.innerHTML = `<td>${esc(record.data)}</td>`;
 *   el.innerHTML = html`<td>${record.data}</td>`;   // tagged form escapes every ${}
 *   el.innerHTML = html`<ul>${raw(trustedMarkup)}</ul>`; // opt out explicitly
 *   a.href = safeUrl(apiValue);                      // http(s) only, else '#'
 */
(function (g) {
  'use strict';
  var MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[&<>"'`]/g, function (c) { return MAP[c]; });
  }

  function Raw(s) { this.s = String(s); }
  function raw(s) { return new Raw(s); }

  function html(strings) {
    var out = strings[0];
    for (var i = 1; i < arguments.length; i++) {
      var v = arguments[i];
      if (Array.isArray(v)) v = v.map(function (x) { return x instanceof Raw ? x.s : esc(x); }).join('');
      else v = v instanceof Raw ? v.s : esc(v);
      out += v + strings[i];
    }
    return out;
  }

  function safeUrl(u) {
    try {
      var url = new URL(String(u), location.href);
      return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : '#';
    } catch (e) { return '#'; }
  }

  g.esc = esc;
  g.html = html;
  g.raw = raw;
  g.safeUrl = safeUrl;
})(typeof window !== 'undefined' ? window : globalThis);
