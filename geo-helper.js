/* =========================================================
   geo-helper.js — Módulo reutilizable de geolocalización (Vanilla JS)
   Sin async/await: la asincronía se encapsula con new Promise()
   y se consume con .then() / .catch() / .finally().
   ========================================================= */

function traducirErrorGeolocalizacion(error) {
  switch (error.code) {
    case 1: // error.PERMISSION_DENIED
      return "Permiso de ubicación denegado. Puedes ingresar tu zona manualmente.";
    case 2: // error.POSITION_UNAVAILABLE
      return "No fue posible determinar tu ubicación (señal GPS o Wi-Fi no disponible).";
    case 3: // error.TIMEOUT
      return "Se agotó el tiempo de espera intentando obtener las coordenadas.";
    default:
      return "Ocurrió un error inesperado al consultar la ubicación.";
  }
}

function obtenerUbicacionActual(opcionesPersonalizadas) {
  const opciones = Object.assign(
    {
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 30000, // Acepta una lectura reciente de hasta 30 segundos
    },
    opcionesPersonalizadas,
  );

  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      const sinSoporte = new Error(
        "Este navegador no soporta la API de Geolocalización.",
      );
      sinSoporte.codigo = 0;
      reject(sinSoporte);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        resolve({
          latitud: posicion.coords.latitude,
          longitud: posicion.coords.longitude,
          precisionMetros: Math.round(
            posicion.coords.accuracy,
          ),
          timestamp: posicion.timestamp,
        });
      },
      (error) => {
        const traducido = new Error(
          traducirErrorGeolocalizacion(error),
        );
        // Conservamos el código nativo (1, 2 o 3) para que la UI pueda decidir el plan B
        traducido.codigo = error.code;
        reject(traducido);
      },
      opciones,
    );
  });
}

// 'granted' | 'denied' | 'prompt'
function consultarEstadoPermisoGeo() {
  if (!("permissions" in navigator)) {
    return Promise.resolve("prompt");
  }

  return navigator.permissions
    .query({ name: "geolocation" })
    .then((resultado) => resultado.state)
    .catch(() => "prompt");
}

// Clasifica la calidad de la señal según el margen de error (en metros)
function clasificarPrecision(precisionMetros) {
  if (precisionMetros < 30) {
    return {
      nivel: "alta",
      etiqueta: "Precisión GPS Alta",
    };
  }
  return {
    nivel: "aprox",
    etiqueta: "Ubicación Aproximada (Wi-Fi / IP)",
  };
}
