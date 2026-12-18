(() => {
  "use strict";
  const CLAVE = "aranceles.plantillas.v1";
  const dialogo = document.getElementById("dialogoPlantillas");
  const abrir = document.getElementById("abrirPlantillas");
  if (!dialogo || !abrir) return;

  const nodo = id => document.getElementById(id);
  const selector = nodo("seleccionarPlantilla");
  const lista = nodo("detallePlantilla");
  const nombre = nodo("nombrePlantilla");
  const guardar = nodo("guardarPlantilla");
  const cargar = nodo("cargarPlantilla");
  const eliminar = nodo("eliminarPlantilla");
  const mensaje = nodo("mensajePlantillas");
  const confirmacion = nodo("confirmacionPlantillas");
  const confirmar = nodo("confirmarPlantilla");
  const cancelar = nodo("cancelarConfirmacionPlantilla");
  let plantillas = [];
  let almacenDisponible = true;
  let operacionPendiente = null;

  function cantidadValida(n) {
    return Number.isSafeInteger(n) && n >= 1;
  }

  function identidad(item) {
    return {
      codigo: String(item.codigo || ""),
      anexo: String(item.anexo || ""),
      descripcion: String(item.descripcion || ""),
      categoria: String(item.categoria || ""),
      tipoUnidad: String(item.tipoUnidad || "")
    };
  }

  function mismaIdentidad(a, b) {
    return ["codigo", "anexo", "descripcion", "categoria", "tipoUnidad"]
      .every(campo => a[campo] === b[campo]);
  }

  function serializarItem(item, catalogo) {
    if (!cantidadValida(item.cantidad)) throw new Error("Hay cantidades inválidas en el presupuesto.");
    const base = identidad(item);
    const coincidencias = catalogo.filter(c => mismaIdentidad(identidad(c), base));
    const entrada = { ...base, cantidad: item.cantidad };
    if (coincidencias.length > 1) {
      entrada.filaExcel = item.filaExcel;
      if (!Number.isSafeInteger(entrada.filaExcel)) throw new Error("No se puede identificar un análisis de forma inequívoca.");
    }
    return entrada;
  }

  function resolverItem(entrada, catalogo) {
    const coincidencias = catalogo.filter(c => mismaIdentidad(identidad(c), entrada));
    const candidatas = entrada.filaExcel === undefined
      ? coincidencias
      : coincidencias.filter(c => c.filaExcel === entrada.filaExcel);
    if (candidatas.length !== 1 || !cantidadValida(entrada.cantidad)) return null;
    return { ...candidatas[0], cantidad: entrada.cantidad };
  }

  function resolverPlantilla(plantilla, catalogo) {
    const items = [];
    const faltantes = [];
    for (const entrada of plantilla.items) {
      const item = resolverItem(entrada, catalogo);
      if (item) items.push(item);
      else faltantes.push(entrada.codigo + " — " + entrada.descripcion);
    }
    return { items, faltantes };
  }

  function normalizarNombre(valor) {
    return valor.trim().replace(/\s+/g, " ");
  }

  function nombreClave(valor) {
    return normalizarNombre(valor).toLocaleLowerCase("es");
  }

  function entradaValida(e) {
    return e && typeof e === "object" &&
      ["codigo", "anexo", "descripcion", "categoria", "tipoUnidad"].every(c => typeof e[c] === "string") &&
      cantidadValida(e.cantidad) &&
      (e.filaExcel === undefined || Number.isSafeInteger(e.filaExcel));
  }

  function leerPlantillas() {
    const dato = localStorage.getItem(CLAVE);
    if (dato === null) return [];
    let contenido;
    try { contenido = JSON.parse(dato); }
    catch { throw new Error("No se pudieron leer las plantillas guardadas. No se sobrescribieron los datos."); }
    if (contenido?.version !== 1 || !Array.isArray(contenido.plantillas) ||
        contenido.plantillas.some(p => !p || typeof p.id !== "string" ||
          typeof p.nombre !== "string" || !normalizarNombre(p.nombre) ||
          !Array.isArray(p.items) || !p.items.length || !p.items.every(entradaValida)) ||
        new Set(contenido.plantillas.map(p => p.id)).size !== contenido.plantillas.length) {
      throw new Error("El formato de las plantillas guardadas no es válido. No se sobrescribieron los datos.");
    }
    return contenido.plantillas;
  }

  function persistirPlantillas(nuevas) {
    localStorage.setItem(CLAVE, JSON.stringify({ version: 1, plantillas: nuevas }));
    return nuevas;
  }

  function informar(texto = "", error = false) {
    mensaje.textContent = texto;
    mensaje.classList.toggle("plantillas-error", error);
    mensaje.hidden = !texto;
  }

  function seleccionada() {
    return plantillas.find(p => p.id === selector.value);
  }

  function actualizarControles() {
    const bloqueado = Boolean(operacionPendiente);
    const elegida = seleccionada();
    selector.disabled = !almacenDisponible || !plantillas.length || bloqueado;
    cargar.disabled = !almacenDisponible || !elegida || bloqueado;
    eliminar.disabled = !almacenDisponible || !elegida || bloqueado;
    nombre.disabled = !almacenDisponible || !state.presupuesto.length || bloqueado;
    guardar.disabled = nombre.disabled;
    nodo("sinPresupuestoPlantilla").hidden = !!state.presupuesto.length;
  }

  function mostrarDetalle() {
    lista.replaceChildren();
    const plantilla = seleccionada();
    if (!plantilla) {
      lista.hidden = true;
      return;
    }
    lista.hidden = false;
    for (const item of plantilla.items) {
      const li = document.createElement("li");
      const etiqueta = document.createElement("span");
      etiqueta.textContent = item.codigo + " — " + item.descripcion;
      const cantidad = document.createElement("strong");
      cantidad.textContent = "× " + item.cantidad.toLocaleString("es-AR");
      li.append(etiqueta, cantidad);
      lista.appendChild(li);
    }
  }

  function actualizarLista(id = "") {
    try {
      plantillas = leerPlantillas();
      almacenDisponible = true;
    } catch (error) {
      plantillas = [];
      almacenDisponible = false;
      informar(error instanceof Error ? error.message : "No se pudo acceder al almacenamiento local.", true);
    }
    selector.replaceChildren();
    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = plantillas.length ? "Seleccioná una plantilla" : "Todavía no hay plantillas guardadas";
    selector.appendChild(inicial);
    [...plantillas].sort((a,b) => a.nombre.localeCompare(b.nombre, "es")).forEach(p => {
      const opcion = document.createElement("option");
      opcion.value = p.id;
      opcion.textContent = p.nombre + " (" + p.items.length + (p.items.length === 1 ? " ítem)" : " ítems)");
      selector.appendChild(opcion);
    });
    selector.value = plantillas.some(p => p.id === id) ? id : "";
    mostrarDetalle();
    actualizarControles();
  }

  function limpiarConfirmacion() {
    operacionPendiente = null;
    confirmacion.hidden = true;
    actualizarControles();
  }

  function solicitarConfirmacion(texto, accion, etiqueta, peligro = false) {
    operacionPendiente = accion;
    nodo("textoConfirmacionPlantilla").textContent = texto;
    confirmar.textContent = etiqueta;
    confirmar.classList.toggle("plantillas-peligro", peligro);
    confirmacion.hidden = false;
    actualizarControles();
    cancelar.focus();
  }

  function ejecutarSeguro(accion) {
    try { accion(); }
    catch (error) {
      informar(error instanceof Error ? error.message : "No se pudo guardar el cambio.", true);
    }
  }

  function nuevaId() {
    return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function crearOActualizar(evento) {
    evento.preventDefault();
    if (operacionPendiente || !almacenDisponible || !state.presupuesto.length) return;
    informar();
    ejecutarSeguro(() => {
      const titulo = normalizarNombre(nombre.value);
      if (!titulo || titulo.length > 70) {
        informar("Ingresá un nombre de hasta 70 caracteres.", true);
        nombre.focus();
        return;
      }
      const items = state.presupuesto.map(item => serializarItem(item, state.catalogo));
      const existentes = leerPlantillas();
      const anterior = existentes.find(p => nombreClave(p.nombre) === nombreClave(titulo));
      const guardarCambios = () => {
        const actuales = leerPlantillas();
        const homonima = actuales.find(p => nombreClave(p.nombre) === nombreClave(titulo));
        if (homonima && homonima.id !== anterior?.id) throw new Error("Ya existe una plantilla con ese nombre. Volvé a intentarlo.");
        if (anterior && !actuales.some(p => p.id === anterior.id)) throw new Error("La plantilla ya no está disponible.");
        const id = anterior?.id || nuevaId();
        const nueva = { id, nombre: titulo, items };
        persistirPlantillas([...actuales.filter(p => p.id !== id), nueva]);
        nombre.value = "";
        actualizarLista(id);
        informar(anterior ? "Plantilla actualizada." : "Plantilla guardada.");
      };
      if (anterior) solicitarConfirmacion('Ya existe la plantilla "' + anterior.nombre + '". ¿Reemplazar sus análisis por los del presupuesto actual?', guardarCambios, "Actualizar");
      else guardarCambios();
    });
  }

  function cargarSeleccionada() {
    if (operacionPendiente || !almacenDisponible) return;
    const p = seleccionada();
    if (!p) return;
    informar();
    const aplicar = () => {
      const actual = leerPlantillas().find(t => t.id === p.id);
      if (!actual) throw new Error("La plantilla ya no está disponible.");
      const { items, faltantes } = resolverPlantilla(actual, state.catalogo);
      if (faltantes.length) {
        informar("No se cargó la plantilla porque estos ítems ya no coinciden con el catálogo vigente: " + faltantes.join("; ") + ". Revisá y volvé a crearla.", true);
        return;
      }
      state.presupuesto = items;
      renderPresupuesto();
      dialogo.close();
    };
    if (state.presupuesto.length) {
      solicitarConfirmacion('¿Cargar "' + p.nombre + '"? Se reemplazarán los análisis del presupuesto actual. El destino se conserva.', aplicar, "Reemplazar");
    } else ejecutarSeguro(aplicar);
  }

  function eliminarSeleccionada() {
    if (operacionPendiente || !almacenDisponible) return;
    const p = seleccionada();
    if (!p) return;
    informar();
    solicitarConfirmacion('¿Eliminar la plantilla "' + p.nombre + '" de este navegador?', () => {
      const actuales = leerPlantillas();
      persistirPlantillas(actuales.filter(t => t.id !== p.id));
      actualizarLista();
      informar("Plantilla eliminada. El presupuesto actual no se modificó.");
    }, "Eliminar", true);
  }

  abrir.addEventListener("click", () => {
    if (typeof tourActivo === "function" && tourActivo()) return;
    informar();
    nombre.value = "";
    limpiarConfirmacion();
    actualizarLista();
    if (!dialogo.open) dialogo.showModal();
  });

  selector.addEventListener("change", () => { informar(); mostrarDetalle(); actualizarControles(); });
  nodo("formGuardarPlantilla").addEventListener("submit", crearOActualizar);
  cargar.addEventListener("click", cargarSeleccionada);
  eliminar.addEventListener("click", eliminarSeleccionada);
  cancelar.addEventListener("click", () => { limpiarConfirmacion(); selector.focus(); });
  confirmar.addEventListener("click", () => {
    const accion = operacionPendiente;
    limpiarConfirmacion();
    if (accion) ejecutarSeguro(accion);
  });
  nodo("cerrarPlantillas").addEventListener("click", () => dialogo.close());
  dialogo.addEventListener("close", () => { limpiarConfirmacion(); abrir.focus({ preventScroll: true }); });
  window.addEventListener("storage", evento => {
    if ((evento.key === CLAVE || evento.key === null) && dialogo.open) {
      limpiarConfirmacion();
      actualizarLista(selector.value);
      if (almacenDisponible) informar("Las plantillas se actualizaron en otra pestaña.");
    }
  });
})();
