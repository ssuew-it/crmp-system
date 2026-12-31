// Adresy modułów opartych na Google Apps Script. Ruch idzie przez api/gas.js,
// który sprawdza uprawnienia (src/data/backends.js). Używaj gasFetch z src/gasClient.js,
// a kolejne parametry doklejaj przez "&".
const gas = (target) => `/api/gas?target=${target}`;

export const CRW_API_URL = gas('sprzet');
export const CRED_API_URL = gas('cred');
export const NOTICES_API_URL = gas('ogloszenia');
export const CALENDAR_API_URL = gas('kalendarz');
export const DOCS_API_URL = gas('dokumenty');
export const STANDS_API_URL = gas('standy');
export const MAP_API_URL = gas('mapa');
export const ARCHIVE_API_URL = gas('archiwum');
export const PROJECTS_API_URL = gas('projekty');
export const ROOM_PLAN_API_URL = gas('planSal');
