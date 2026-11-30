/* =========================================================
   app.js — Lógica de UI, pre-permiso y consumo de geo-helper.js
   Sin async/await ni librerías: solo .then() / .catch() / .finally()
   Requiere que geo-helper.js se cargue ANTES (ver index.html).
   ========================================================= */

/* ---------- 1. Service Worker ---------- */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .then((registro) => console.log("Service worker registrado. Scope:", registro.scope))
    .catch((error) => console.error("No se pudo registrar el service worker:", error));
}

/* ---------- 2. Referencias al DOM ---------- */
const $ = (id) => document.getElementById(id);

const btnInstalar = $("btn-instalar");
const btnAdjuntar = $("btn-adjuntar");
const btnCercanas = $("btn-cercanas");
const btnConfirmar = $("btn-confirmar-permiso");
const btnCancelar = $("btn-cancelar-permiso");
const btnUsarZona = $("btn-usar-zona");
const estadoGeo = $("estado-geo");
const avisoPermiso = $("aviso-permiso");
const avisoDenegado = $("aviso-denegado");
const planB = $("plan-b");
const resultado = $("resultado");
const panelSucursales = $("sucursales");

/* ---------- 3. Utilidades de interfaz ---------- */
// tipo: "ok" | "error" | "cargando" | undefined
function mostrarEstado(texto, tipo) {
  estadoGeo.textContent = texto;
  estadoGeo.classList.remove("ok", "error", "cargando");
  if (tipo) estadoGeo.classList.add(tipo);
}

function mostrarCargando(texto) {
  mostrarEstado(texto, "cargando");
  btnAdjuntar.disabled = true;
  btnCercanas.disabled = true;
}

function ocultarCargando() {
  btnAdjuntar.disabled = false;
  btnCercanas.disabled = false;
}

function mostrarMensajeError(texto) {
  mostrarEstado(texto, "error");
}

function ocultarAvisos() {
  avisoPermiso.hidden = true;
  avisoDenegado.hidden = true;
}

function habilitarSelectorManualZona() {
  planB.hidden = false;
}

function mostrarDenegado() {
  ocultarAvisos();
  avisoDenegado.hidden = false;
  habilitarSelectorManualZona();
  mostrarMensajeError("Ubicación bloqueada. Elige tu zona manualmente o reactiva el permiso.");
}

/* Marcador visual: el tamaño del anillo crece con el margen de error (escala logarítmica) */
function renderizarResultadoUbicacion(ubicacion) {
  const calidad = clasificarPrecision(ubicacion.precisionMetros);

  $("dato-lat").textContent = ubicacion.latitud.toFixed(5);
  $("dato-lon").textContent = ubicacion.longitud.toFixed(5);
  $("dato-precision").textContent = `± ${ubicacion.precisionMetros.toLocaleString("es-MX")} m`;
  $("dato-hora").textContent = new Date(ubicacion.timestamp).toLocaleTimeString("es-MX");

  const insignia = $("insignia");
  insignia.textContent = calidad.etiqueta;
  insignia.className = `insignia ${calidad.nivel}`;

  const tamano = 20 + (100 * Math.log10(1 + ubicacion.precisionMetros)) / Math.log10(10001);
  const anillo = $("anillo");
  anillo.style.width = anillo.style.height = `${Math.min(tamano, 120)}px`;
  anillo.className = `anillo ${calidad.nivel}`;

  resultado.hidden = false;
  planB.hidden = true;
  ocultarAvisos();
  mostrarEstado(`Ubicación obtenida con un margen de error de ${ubicacion.precisionMetros} m.`, "ok");
}

/* ---------- 4. Casos de uso que consumen el helper ---------- */
// Uso 1: adjuntar coordenadas a un reporte técnico
function enviarReporteConUbicacion(datosFormulario) {
  mostrarCargando("Obteniendo coordenadas…");

  return obtenerUbicacionActual({ enableHighAccuracy: true, timeout: 7000 })
    .then((ubicacion) => {
      const paqueteCompleto = Object.assign({}, datosFormulario, { coordenadas: ubicacion });
      console.log("Paquete listo para enviar o encolar en IndexedDB:", paqueteCompleto);
      $("paquete-json").textContent = JSON.stringify(paqueteCompleto, null, 2);
      renderizarResultadoUbicacion(ubicacion);
    })
    .catch((error) => {
      console.warn("[Geo] Fallback activado:", error.message);
      if (error.codigo === 1) {
        mostrarDenegado();
      } else {
        mostrarMensajeError(error.message);
        habilitarSelectorManualZona(); // Plan B sin bloquear al usuario
      }
    })
    .finally(ocultarCargando);
}

// Uso 2: lectura rápida de baja precisión para filtrar sucursales cercanas
const SUCURSALES_EJEMPLO = [
  { nombre: "Centro (Zócalo)", lat: 19.4326, lon: -99.1332 },
  { nombre: "Polanco", lat: 19.434, lon: -99.195 },
  { nombre: "Coyoacán", lat: 19.35, lon: -99.162 },
  { nombre: "Santa Fe", lat: 19.359, lon: -99.259 },
  { nombre: "Guadalajara Centro", lat: 20.6767, lon: -103.3475 },
  { nombre: "Monterrey Centro", lat: 25.67, lon: -100.309 },
];

// Distancia en km entre dos coordenadas (fórmula de Haversine)
function distanciaKm(lat1, lon1, lat2, lon2) {
  const rad = (g) => (g * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function buscarSucursalesCercanas() {
  mostrarCargando("Buscando sucursales cercanas…");

  return obtenerUbicacionActual({ enableHighAccuracy: false, maximumAge: 60000 })
    .then((ubicacion) => {
      console.log(`Filtrando sucursales cerca de ${ubicacion.latitud}, ${ubicacion.longitud}`);

      const cercanas = SUCURSALES_EJEMPLO
        .map((s) => Object.assign({}, s, {
          km: distanciaKm(ubicacion.latitud, ubicacion.longitud, s.lat, s.lon),
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);

      const lista = $("lista-sucursales");
      lista.textContent = "";
      cercanas.forEach((s) => {
        const li = document.createElement("li");
        const nombre = document.createElement("span");
        nombre.textContent = s.nombre;
        const dist = document.createElement("span");
        dist.className = "km";
        dist.textContent = `${s.km.toFixed(1)} km`;
        li.append(nombre, dist);
        lista.appendChild(li);
      });

      panelSucursales.hidden = false;
      ocultarAvisos();
      planB.hidden = true;
      mostrarEstado("Sucursales ordenadas por distancia.", "ok");
    })
    .catch((error) => {
      console.warn("[Geo] Fallback activado:", error.message);
      if (error.codigo === 1) {
        mostrarDenegado();
      } else {
        mostrarMensajeError(error.message);
        habilitarSelectorManualZona();
      }
    })
    .finally(ocultarCargando);
}

/* ---------- 5. Flujo de pre-permiso ---------- */
// Acción pendiente: se ejecuta solo cuando el usuario confirma en NUESTRA interfaz
let accionPendiente = null;

function iniciarFlujoUbicacion(accion) {
  // Se llama siempre desde un click directo (requisito de iOS/Safari)
  return consultarEstadoPermisoGeo().then((estado) => {
    if (estado === "granted") {
      ocultarAvisos();
      return accion();
    }
    if (estado === "denied") {
      mostrarDenegado();
      return;
    }
    // 'prompt': explicamos primero, el diálogo nativo llega solo tras confirmar
    accionPendiente = accion;
    avisoDenegado.hidden = true;
    avisoPermiso.hidden = false;
    avisoPermiso.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

btnAdjuntar.addEventListener("click", () => {
  iniciarFlujoUbicacion(() =>
    enviarReporteConUbicacion({ descripcion: $("descripcion").value.trim() }),
  );
});

btnCercanas.addEventListener("click", () => {
  iniciarFlujoUbicacion(buscarSucursalesCercanas);
});

btnConfirmar.addEventListener("click", () => {
  avisoPermiso.hidden = true;
  if (accionPendiente) {
    const accion = accionPendiente;
    accionPendiente = null;
    accion();
  }
});

btnCancelar.addEventListener("click", () => {
  accionPendiente = null;
  avisoPermiso.hidden = true;
  mostrarEstado("No se compartió tu ubicación. Puedes elegir tu zona manualmente.");
  habilitarSelectorManualZona();
});

/* ---------- 6. Plan B: zona manual ---------- */
btnUsarZona.addEventListener("click", () => {
  const zona = $("zona-manual").value;
  if (!zona) {
    mostrarMensajeError("Selecciona una zona de la lista para continuar.");
    return;
  }

  const paquete = {
    descripcion: $("descripcion").value.trim(),
    zonaManual: zona,
    coordenadas: null,
  };
  $("paquete-json").textContent = JSON.stringify(paquete, null, 2);

  $("dato-lat").textContent = "—";
  $("dato-lon").textContent = "—";
  $("dato-precision").textContent = "Zona elegida por ti";
  $("dato-hora").textContent = new Date().toLocaleTimeString("es-MX");
  const insignia = $("insignia");
  insignia.textContent = `Zona manual: ${zona}`;
  insignia.className = "insignia manual";
  const anillo = $("anillo");
  anillo.style.width = anillo.style.height = "120px";
  anillo.className = "anillo manual";

  resultado.hidden = false;
  mostrarEstado(`Se usará la zona “${zona}” en tu reporte.`, "ok");
});

/* ---------- 7. Instalabilidad ---------- */
let eventoInstalacionDiferido = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  eventoInstalacionDiferido = event;
  btnInstalar.hidden = false;
});

btnInstalar.addEventListener("click", () => {
  if (!eventoInstalacionDiferido) return;
  eventoInstalacionDiferido.prompt();
  eventoInstalacionDiferido.userChoice
    .then((r) => console.log("Resultado de instalación:", r.outcome))
    .catch((error) => console.error("Error en el flujo de instalación:", error))
    .finally(() => {
      eventoInstalacionDiferido = null;
      btnInstalar.hidden = true;
    });
});

window.addEventListener("appinstalled", () => {
  eventoInstalacionDiferido = null;
  btnInstalar.hidden = true;
});

const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const yaInstalada =
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
if (esIOS && !yaInstalada) $("ayuda-ios").hidden = false;
