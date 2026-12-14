/**
 * Manda el token en todas las llamadas a /api, sin tocar las 125 que ya
 * existen.
 *
 * El Tablero llama a la API con `fetch("/api/...")` directo, repartido en 33
 * archivos; Compras usa su servicio `api`. En vez de reescribir todo eso, se
 * envuelve `fetch` una sola vez al arrancar: si la URL es de nuestra API y hay
 * token guardado, le agrega el Authorization.
 *
 * Solo toca las llamadas a `/api` del mismo origen. Cualquier otro fetch —a un
 * CDN, a un servicio externo— pasa intacto y sin el token.
 */
// Lo publicado llama directo al back (14/12/2026). Antes pasaba por el
// reenvío de /api de vercel.json y Vercel contaba cada consulta dos veces:
// en el front y en el back (el plan gratis tiene un millón de pedidos por
// cada 30 días). El reenvío sigue en vercel.json: lo que no pase por acá
// (un link o una imagen con /api) anda igual que antes. En desarrollo sigue
// yendo a /api, al proxy de Vite. VITE_API_URL cambia la dirección del back.
const BACK = import.meta.env.PROD
  ? (import.meta.env.VITE_API_URL || "https://tablero-la-martina-back.vercel.app").replace(/\/$/, "")
  : "";

export function instalarFetchConToken() {
  const original = window.fetch;

  window.fetch = (entrada, opciones = {}) => {
    const url = typeof entrada === "string" ? entrada : entrada?.url || "";
    const esNuestraApi = url.startsWith("/api/") || url.startsWith("/api?");
    if (!esNuestraApi) return original(entrada, opciones);
    const destino = BACK + url;
    const token = localStorage.getItem("token");

    if (!token) return original(destino, opciones);

    // No se pisa un Authorization que la llamada ya traiga: el servicio `api`
    // de Compras pone el suyo.
    const headers = new Headers(opciones.headers || {});
    if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);

    return original(destino, { ...opciones, headers }).then((res) => {
      // /api/auth queda afuera: ahí un 401 es "contraseña incorrecta", no sesión vencida.
      if (res.status === 401 && !url.startsWith("/api/auth/")) cerrarSesionVencida();
      return res;
    });
  };
}

// El token dura 12h. Vencido, la pantalla seguía "logueada" y cada llamada
// daba 401; se corta la sesión y se vuelve al login, igual que el servicio
// `api` de Compras.
function cerrarSesionVencida() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  if (window.location.pathname !== "/login") window.location.assign("/login");
}
