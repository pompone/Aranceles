const tourSteps = [
  { selector: "#codigoBusqueda", titulo: "Buscar por código o nombre", texto: "Escribí el código completo, una parte o el nombre del análisis. Por ejemplo: FA1 o Acidez." },
  { selector: "#filtroAnexo", titulo: "Filtrar por anexo", texto: "Después de escribir una búsqueda, podés limitar las coincidencias a análisis o servicios de fiscalización." },
  { selector: ".table-wrap", demo: "resultados", titulo: "Resultados de búsqueda", texto: "Acá aparecen las coincidencias, con su código, descripción, unidad y precio unitario." },
  { selector: ".add-btn", alternativa: ".table-wrap", demo: "resultados", titulo: "Agregar un análisis", texto: "Elegí la cantidad y presioná Agregar para incorporarlo al presupuesto." },
  { selector: ".values-card", titulo: "Valores vigentes", texto: "La aplicación obtiene los valores de UA, UF y GAVET desde Google Sheets. Si no son del mes actual o no se pueden verificar, la impresión y exportación se bloquean hasta reintentar la conexión." },
  { selector: "#laboratorioSeleccionado", titulo: "Destino del presupuesto", texto: "Seleccioná el laboratorio o la opción Otros. En ese caso, indicá también la URESA correspondiente." },
  { selector: "#listaPresupuesto", alternativa: ".budget-card", demo: "presupuesto", titulo: "Presupuesto", texto: "Acá se muestran los análisis agregados. Podés ajustar sus cantidades o quitarlos. El total estimado se recalcula automáticamente." },
  { selector: "#abrirPlantillas", alternativa: ".budget-card", titulo: "Plantillas de análisis", texto: "Guardá los análisis y cantidades del presupuesto como una plantilla propia. Podés cargarla cuando quieras con los aranceles vigentes. Las plantillas se guardan únicamente en este navegador." },
  { selector: "#exportarCsv", titulo: "Exportar CSV", texto: "Descargá el detalle de los análisis, cantidades e importes en formato CSV, compatible con Excel. No incluye los datos personales del cliente." },
  { selector: "#imprimir", titulo: "Abrir el formulario de impresión", texto: "Agregá al menos un análisis, seleccioná el destino y presioná Imprimir para abrir el formulario del cliente." },
  { selector: "#tourCliente .client-grid", alternativa: "#tourCliente", demo: "cliente", titulo: "Datos del cliente (opcionales)", texto: "Podés completar el nombre, identificación, domicilio, localidad, teléfono, correo y número de presupuesto. Todos estos datos son opcionales." },
  { selector: '#tourCliente [name="fuente"]', alternativa: "#tourCliente", demo: "cliente", titulo: "Ajustar el tamaño del texto", texto: "Elegí el tamaño de letra de 8 a 12 puntos (10 por defecto). La fecha de emisión se completa automáticamente." },
  { selector: '#tourCliente button[type="submit"]', alternativa: "#tourCliente", demo: "cliente", titulo: "Imprimir o guardar PDF", texto: "Presioná Imprimir / Guardar PDF para abrir la vista de impresión del navegador. Solo se mostrarán los datos del cliente que hayas completado." }
];

let tourIndex = 0;
let tourOverlay, tourHighlight, tourBox, tourStepNumber, tourTitle, tourText;
let tourPreviousButton, tourNextButton, tourCloseButton, tourNota;
let tourCliente, tourBusquedaOriginal, tourPresupuestoOriginal, tourFocoOriginal;
let tourScrollOriginal, tourFrame = 0;

function tourActivo() {
  return Boolean(tourBox?.classList.contains("active"));
}

function crearTour() {
  tourOverlay = document.createElement("div");
  tourOverlay.className = "tour-overlay";

  tourHighlight = document.createElement("div");
  tourHighlight.className = "tour-highlight";
  tourHighlight.setAttribute("aria-hidden", "true");

  tourBox = document.createElement("div");
  tourBox.className = "tour-box";
  tourBox.setAttribute("role", "dialog");
  tourBox.setAttribute("aria-modal", "true");
  tourBox.setAttribute("aria-label", "Ayuda guiada");

  tourBox.innerHTML = `
    <span class="tour-step-number" aria-live="polite"></span>
    <h3 class="tour-title"></h3>
    <p class="tour-text"></p>
    <p class="tour-nota" hidden></p>
    <div class="tour-actions">
      <button type="button" class="tour-button tour-button-close" id="tourCerrar">Cerrar</button>
      <div class="tour-actions-group">
        <button type="button" class="tour-button tour-button-secondary" id="tourAnterior">Anterior</button>
        <button type="button" class="tour-button tour-button-primary" id="tourSiguiente">Siguiente</button>
      </div>
    </div>
  `;

  document.body.append(tourOverlay, tourHighlight, tourBox);
  tourStepNumber = tourBox.querySelector(".tour-step-number");
  tourTitle = tourBox.querySelector(".tour-title");
  tourText = tourBox.querySelector(".tour-text");
  tourNota = tourBox.querySelector(".tour-nota");
  tourPreviousButton = tourBox.querySelector("#tourAnterior");
  tourNextButton = tourBox.querySelector("#tourSiguiente");
  tourCloseButton = tourBox.querySelector("#tourCerrar");

  tourPreviousButton.addEventListener("click", mostrarPasoAnterior);
  tourNextButton.addEventListener("click", mostrarPasoSiguiente);
  tourCloseButton.addEventListener("click", cerrarTour);
  tourOverlay.addEventListener("click", cerrarTour);
  window.addEventListener("resize", () => { if (tourActivo()) mostrarPasoActual(); });
  window.addEventListener("scroll", actualizarPosicionTour, true);
  document.addEventListener("keydown", manejarTecladoTour);
}

function iniciarTour() {
  if (tourActivo()) return;
  if (!tourOverlay) crearTour();
  tourIndex = 0;
  tourFocoOriginal = document.activeElement;
  tourScrollOriginal = { left: window.scrollX, top: window.scrollY };
  tourBusquedaOriginal = null;
  tourPresupuestoOriginal = null;

  document.body.classList.add("tour-open");
  tourOverlay.classList.add("active");
  tourBox.classList.add("active");
  mostrarPasoActual();
  tourNextButton.focus({ preventScroll: true });
}

function cerrarTour() {
  if (!tourActivo()) return;
  cancelAnimationFrame(tourFrame);
  tourFrame = 0;
  tourOverlay.classList.remove("active", "sin-destino");
  tourHighlight.classList.remove("active");
  tourBox.classList.remove("active");
  ocultarClienteTour();

  // Los ejemplos nunca se conservan en el presupuesto ni en el buscador.
  if (tourPresupuestoOriginal !== null) {
    state.presupuesto = tourPresupuestoOriginal;
    tourPresupuestoOriginal = null;
    renderPresupuesto();
  }
  if (tourBusquedaOriginal !== null) {
    const input = document.getElementById("codigoBusqueda");
    const filtro = document.getElementById("filtroAnexo");
    if (input && filtro) {
      input.value = tourBusquedaOriginal.texto;
      filtro.value = tourBusquedaOriginal.anexo;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    tourBusquedaOriginal = null;
  }

  document.body.classList.remove("tour-open");
  document.body.style.removeProperty("--tour-espacio-inferior");
  if (tourScrollOriginal) window.scrollTo({ ...tourScrollOriginal, behavior: "instant" });
  if (tourFocoOriginal?.isConnected) tourFocoOriginal.focus({ preventScroll: true });
}

function ejemploTour() {
  return state.catalogo.find(item => item.codigoNormalizado === "FA1")
    || state.catalogo.find(item => item.codigo && item.idInterno);
}

function mostrarResultadosTour() {
  if (document.querySelector(".add-btn")) return;
  const item = ejemploTour();
  const input = document.getElementById("codigoBusqueda");
  const filtro = document.getElementById("filtroAnexo");
  if (!item || !input || !filtro) return;
  if (tourBusquedaOriginal === null) tourBusquedaOriginal = { texto: input.value, anexo: filtro.value };
  filtro.value = "TODOS";
  input.value = item.codigo;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  if (!document.querySelector(".add-btn")) {
    renderResultados([item], { estado: "busqueda", texto: item.codigo });
  }
}

function mostrarPresupuestoTour() {
  if (state.presupuesto.length) return;
  const item = ejemploTour();
  if (!item) return;
  tourPresupuestoOriginal = state.presupuesto;
  state.presupuesto = [{ ...item, cantidad: 1 }];
  renderPresupuesto();
}

function mostrarClienteTour() {
  if (tourCliente) {
    tourCliente.hidden = false;
    return;
  }
  const original = document.querySelector("#dialogoCliente form");
  if (!original) return;
  const copia = original.cloneNode(true);
  copia.removeAttribute("id");
  copia.querySelectorAll("[id]").forEach(nodo => nodo.removeAttribute("id"));
  copia.querySelectorAll("input").forEach(input => { input.value = ""; });
  copia.querySelectorAll("select").forEach(select => { select.value = select.name === "fuente" ? "10" : ""; });
  copia.querySelectorAll("[autofocus]").forEach(nodo => nodo.removeAttribute("autofocus"));
  const fecha = copia.querySelector('[name="fecha"]');
  if (fecha) {
    const hoy = new Date();
    fecha.value = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  copia.addEventListener("submit", evento => evento.preventDefault());
  tourCliente = document.createElement("div");
  tourCliente.id = "tourCliente";
  tourCliente.className = "client-dialog tour-client-preview";
  tourCliente.setAttribute("aria-hidden", "true");
  tourCliente.inert = true;
  const etiqueta = document.createElement("p");
  etiqueta.className = "tour-cliente-etiqueta";
  etiqueta.textContent = "Vista de ejemplo · no se emitirá ningún presupuesto";
  tourCliente.append(etiqueta, copia);
  document.body.appendChild(tourCliente);
}

function ocultarClienteTour() {
  tourCliente?.remove();
  tourCliente = null;
}

function buscarElementoPaso(paso) {
  return document.querySelector(paso.selector)
    || (paso.alternativa ? document.querySelector(paso.alternativa) : null);
}

function mostrarPasoActual() {
  const paso = tourSteps[tourIndex];
  if (!paso || !tourActivo()) return;
  cancelAnimationFrame(tourFrame);
  tourFrame = 0;

  if (paso.demo === "resultados") mostrarResultadosTour();
  if (paso.demo === "presupuesto") mostrarPresupuestoTour();
  if (paso.demo === "cliente") mostrarClienteTour();
  else ocultarClienteTour();

  tourStepNumber.textContent = `Paso ${tourIndex + 1} de ${tourSteps.length}`;
  tourTitle.textContent = paso.titulo;
  tourText.textContent = paso.texto;
  tourPreviousButton.disabled = tourIndex === 0;
  tourNextButton.textContent = tourIndex === tourSteps.length - 1 ? "Finalizar" : "Siguiente";

  const ejemplo = tourBusquedaOriginal !== null
    || tourPresupuestoOriginal !== null
    || paso.demo === "cliente";
  tourNota.hidden = !ejemplo;
  tourNota.textContent = ejemplo ? "Ejemplo temporal: al cerrar la ayuda se restaura el estado anterior." : "";

  prepararEspacioTour();
  const elemento = buscarElementoPaso(paso);
  if (elemento) desplazarAlElementoTour(elemento);
  posicionarTour();
  actualizarPosicionTour();
}

function mostrarPasoSiguiente() {
  if (tourIndex >= tourSteps.length - 1) cerrarTour();
  else { tourIndex++; mostrarPasoActual(); }
}

function mostrarPasoAnterior() {
  if (tourIndex > 0) { tourIndex--; mostrarPasoActual(); }
}

function tourApilado() { return window.innerWidth <= 1270; }

function prepararEspacioTour() {
  // La reserva permite desplazar hasta los controles del pie sin taparlos.
  const espacio = tourApilado() ? tourBox.offsetHeight + 36 : 0;
  document.body.style.setProperty("--tour-espacio-inferior", `${espacio}px`);
  if (tourCliente) tourCliente.style.setProperty("--tour-altura-caja", `${tourBox.offsetHeight}px`);
}

function desplazarAlElementoTour(elemento) {
  if (tourCliente?.contains(elemento)) {
    if (elemento !== tourCliente) {
      const rect = elemento.getBoundingClientRect();
      const cont = tourCliente.getBoundingClientRect();
      tourCliente.scrollTop += rect.top - cont.top - 20;
    }
    return;
  }
  elemento.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
  const rect = elemento.getBoundingClientRect();
  const limite = window.innerHeight - (tourApilado() ? tourBox.offsetHeight + 32 : 16);
  const disponible = Math.max(40, limite - 32);
  const topDeseado = 16 + Math.max(0, (disponible - Math.min(rect.height, disponible)) / 2);
  window.scrollBy({ top: rect.top - topDeseado, behavior: "instant" });
}

function posicionarTour() {
  if (!tourActivo()) return;
  const elemento = buscarElementoPaso(tourSteps[tourIndex]);
  const ancho = window.innerWidth;
  const alto = window.innerHeight;
  const margen = 12;
  const apilado = tourApilado();
  const limite = apilado ? alto - tourBox.offsetHeight - 24 : alto - margen;
  const rect = elemento?.getBoundingClientRect();
  const contenedor = tourCliente && elemento && tourCliente.contains(elemento) ? tourCliente.getBoundingClientRect()
    : elemento?.closest(".table-wrap")?.getBoundingClientRect();
  const izquierda = rect ? Math.max(margen, rect.left - 6, contenedor ? contenedor.left : margen) : 0;
  const derecha = rect ? Math.min(ancho - margen, rect.right + 6, contenedor ? contenedor.right : ancho) : 0;
  const arriba = rect ? Math.max(margen, rect.top - 6, contenedor ? contenedor.top : margen) : 0;
  const abajo = rect ? Math.min(limite, rect.bottom + 6, contenedor ? contenedor.bottom : limite) : 0;
  const visible = derecha > izquierda && abajo > arriba;
  tourOverlay.classList.toggle("sin-destino", !visible);
  tourHighlight.classList.toggle("active", visible);
  if (visible) {
    Object.assign(tourHighlight.style, {
      left: `${izquierda}px`, top: `${arriba}px`,
      width: `${derecha - izquierda}px`, height: `${abajo - arriba}px`
    });
  }

  if (apilado) {
    Object.assign(tourBox.style, { left: "16px", right: "16px", top: "auto", bottom: "16px" });
    return;
  }

  const w = tourBox.offsetWidth;
  const h = tourBox.offsetHeight;
  const clamp = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));
  const centroY = visible ? (arriba + abajo - h) / 2 : (alto - h) / 2;
  const centroX = visible ? (izquierda + derecha - w) / 2 : (ancho - w) / 2;
  let x = clamp(centroX, margen, ancho - w - margen);
  let y = clamp(centroY, margen, alto - h - margen);

  if (visible) {
    const separacion = 16;
    // Si el formulario de ejemplo está abierto, el globo se mantiene fuera de él.
    const zona = tourCliente ? tourCliente.getBoundingClientRect() : { left: izquierda, right: derecha, top: arriba, bottom: abajo };
    const opciones = [
      { x: zona.right + separacion, y, cabe: zona.right + separacion + w <= ancho - margen },
      { x: zona.left - w - separacion, y, cabe: zona.left - w - separacion >= margen },
      { x, y: zona.bottom + separacion, cabe: zona.bottom + separacion + h <= alto - margen },
      { x, y: zona.top - h - separacion, cabe: zona.top - h - separacion >= margen }
    ];
    const opcion = opciones.find(o => o.cabe);
    if (opcion) { x = opcion.x; y = opcion.y; }
    else {
      // En un panel grande, priorizar el lado con menos superposición.
      x = izquierda > ancho - derecha ? margen : ancho - w - margen;
      y = clamp(y, margen, alto - h - margen);
    }
  }
  Object.assign(tourBox.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
}

function actualizarPosicionTour() {
  if (!tourActivo() || tourFrame) return;
  tourFrame = requestAnimationFrame(() => { tourFrame = 0; posicionarTour(); });
}

function manejarTecladoTour(evento) {
  if (!tourActivo()) return;
  if (evento.key === "Escape") { evento.preventDefault(); cerrarTour(); }
  if (evento.key === "ArrowRight") { evento.preventDefault(); mostrarPasoSiguiente(); }
  if (evento.key === "ArrowLeft") { evento.preventDefault(); mostrarPasoAnterior(); }
  if (evento.key === "Tab") {
    const botones = [...tourBox.querySelectorAll("button:not([disabled])")];
    const primero = botones[0], ultimo = botones[botones.length - 1];
    if (evento.shiftKey && (document.activeElement === primero || !tourBox.contains(document.activeElement))) {
      evento.preventDefault(); ultimo.focus();
    } else if (!evento.shiftKey && (document.activeElement === ultimo || !tourBox.contains(document.activeElement))) {
      evento.preventDefault(); primero.focus();
    }
  }
}

window.iniciarTour = iniciarTour;
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btnAyuda")?.addEventListener("click", iniciarTour);
});
