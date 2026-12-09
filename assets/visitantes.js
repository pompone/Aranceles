import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getDatabase,
  get,
  increment,
  ref,
  push,
  set,
  onValue,
  onDisconnect,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAYnfHzcl8oYQ-G5-0QqQmOd9VGEWbR_Vo",
  authDomain: "aranceles-visitantes.firebaseapp.com",
  databaseURL: "https://aranceles-visitantes-default-rtdb.firebaseio.com",
  projectId: "aranceles-visitantes",
  storageBucket: "aranceles-visitantes.firebasestorage.app",
  messagingSenderId: "462580068455",
  appId: "1:462580068455:web:e15be6cc6bee1e111624c2"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const contador = document.getElementById("visitantesActivos");
const sesionesRef = ref(db, "presence/aranceles");
const conexionRef = ref(db, ".info/connected");
const periodoVisitas = document.getElementById("periodoVisitas");
const totalVisitasMes = document.getElementById("totalVisitasMes");
const zonaHoraria = "America/Argentina/Buenos_Aires";
const formatoPeriodo = new Intl.DateTimeFormat("es-AR", {
  timeZone: zonaHoraria,
  year: "numeric",
  month: "2-digit"
});
const formatoMes = new Intl.DateTimeFormat("es-AR", {
  timeZone: zonaHoraria,
  month: "long"
});
const formatoTotal = new Intl.NumberFormat("es-AR");
let mesRegistrado;
let mesMostrado;
let sincronizandoVisitas = false;

function sesionYaContada(clave) {
  try {
    return sessionStorage.getItem(clave) === "1";
  } catch {
    return false;
  }
}

function guardarVisitaEnSesion(clave) {
  try {
    sessionStorage.setItem(clave, "1");
  } catch {
    // Si el navegador bloquea el almacenamiento, queda el registro en memoria.
  }
}

async function sincronizarVisitasMensuales() {
  if (!periodoVisitas || !totalVisitasMes || sincronizandoVisitas) {
    return;
  }

  const ahora = new Date();
  const partes = formatoPeriodo.formatToParts(ahora);
  const anio = partes.find(({ type }) => type === "year").value;
  const mes = partes.find(({ type }) => type === "month").value;
  const periodo = `${anio}-${mes}`;
  const claveSesion = `aranceles:visita:${periodo}`;
  const visitasRef = ref(db, `visitasMensuales/aranceles/${periodo}`);

  periodoVisitas.textContent = `Visitas en ${formatoMes.format(ahora)}`;
  if (mesMostrado !== periodo) totalVisitasMes.textContent = "—";

  sincronizandoVisitas = true;
  try {
    if (mesRegistrado !== periodo && !sesionYaContada(claveSesion)) {
      await set(visitasRef, increment(1));
      guardarVisitaEnSesion(claveSesion);
    }
    mesRegistrado = periodo;
    const snapshot = await get(visitasRef);
    totalVisitasMes.textContent = formatoTotal.format(snapshot.val() ?? 0);
    mesMostrado = periodo;
  } catch (error) {
    console.warn("No se pudieron actualizar las visitas del mes.", error);
  } finally {
    sincronizandoVisitas = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void sincronizarVisitasMensuales();
});

function actualizarContador(valor) {
  if (!contador) {
    return;
  }

  contador.textContent = valor;
}

onValue(conexionRef, (snapshot) => {
  if (snapshot.val() !== true) {
    return;
  }

  const miSesionRef = push(sesionesRef);
  void sincronizarVisitasMensuales();

  onDisconnect(miSesionRef)
    .remove()
    .then(() => {
      return set(miSesionRef, {
        conectadoDesde: serverTimestamp(),
        userAgent: navigator.userAgent
      });
    })
    .catch((error) => {
      console.error("No se pudo registrar la presencia del visitante.", error);
    });
});

onValue(
  sesionesRef,
  (snapshot) => {
    const sesiones = snapshot.val() || {};
    actualizarContador(Object.keys(sesiones).length);
  },
  (error) => {
    console.error("No se pudo leer el contador de visitantes.", error);
    actualizarContador("-");
  }
);
