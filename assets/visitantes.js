import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getDatabase,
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