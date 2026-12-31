// Wklej na KOŃCU każdego skryptu, a w doGet i doPost jako pierwszą linię dodaj:
//   var blokada = brakKlucza_(e); if (blokada) return blokada;
// (doGet i doPost muszą mieć parametr: function doGet(e) { ... })

// =============================================================================
// KLUCZ CRA — skrypt odpowiada tylko serwerowi CRA (api/gas.js).
// Ustawienia projektu → Właściwości skryptu → CRA_KLUCZ (ta sama wartość co
// GAS_PROXY_KEY w Vercelu). Dopóki właściwość jest pusta, blokada nie działa.
// =============================================================================
function brakKlucza_(e) {
  var klucz = PropertiesService.getScriptProperties().getProperty('CRA_KLUCZ');
  if (!klucz) return null;
  if (e && e.parameter && e.parameter.klucz === klucz) return null;
  return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Brak dostępu' }))
    .setMimeType(ContentService.MimeType.JSON);
}
