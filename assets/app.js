const GOOGLE_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1gQmH3CKwISJKg4YUGKuEMgjG_HZRETM85JzdP7sNjjE/edit?usp=sharing";

const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const relojArgentina = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" });
let valoresVerificados = false;
let cargandoValores = false;
let motivoBloqueo = "Cargando valores vigentes...";

const state = {
  catalogo: Array.isArray(window.CATALOGO_INICIAL)
    ? window.CATALOGO_INICIAL.map((item, index) => ({
        ...item,
        idInterno: `item-${index}`
      }))
    : [],

  valores: {},

  presupuesto: []
};

const $ = (id) => document.getElementById(id);

function actualizarEstadoDrive(texto, tipo = "ok") {
  const estado = $("estadoDrive");
  const icono = $("estadoDriveIcono");
  const textoNodo = $("estadoDriveTexto");

  if (!estado || !icono || !textoNodo) {
    return;
  }

  estado.className = `status status-${tipo}`;
  textoNodo.textContent = texto;

  if (tipo === "ok") {
    icono.textContent = "✔";
  } else if (tipo === "error") {
    icono.textContent = "✖";
  } else {
    icono.textContent = "⏳";
  }
}

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS"
});

function normalizarCodigo(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function valorUnidad(tipo) {
  return valoresVerificados ? state.valores[tipo] : NaN;
}

function subtotalItem(item, cantidad = 1) {
  return (
    Number(item.unidades || 0) *
    valorUnidad(item.tipoUnidad) *
    Number(cantidad || 0)
  );
}

function formatearImporte(valor) {
  return valoresVerificados && Number.isFinite(valor) ? money.format(valor) : "—";
}

function fechaArgentina(hoy = new Date()) {
  const p = Object.fromEntries(relojArgentina.formatToParts(hoy).filter(x => x.type !== "literal").map(x => [x.type, x.value]));
  return { anio: Number(p.year), mes: Number(p.month), iso: `${p.year}-${p.month}-${p.day}` };
}

// Ante un separador ambiguo, el CSV no se acepta: se intenta JSONP con los números crudos.
function parseNumeroArancel(valor) {
  if (typeof valor === "number") return valor;
  const s = String(valor ?? "").trim();
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return Number(s.replaceAll(".", "").replace(",", "."));
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) return Number(s.replaceAll(",", ""));
  if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) return Number(s.replaceAll(".", ""));
  if (/^\d{1,3}(,\d{3}){2,}$/.test(s)) return Number(s.replaceAll(",", ""));
  if (/^\d{1,3}[.,]\d{3}$/.test(s)) return NaN;
  if (/^\d+[.,]\d+$/.test(s)) return Number(s.replace(",", "."));
  return NaN;
}

function periodoVigente(valores, hoy = new Date()) {
  const fecha = fechaArgentina(hoy);
  return MESES.indexOf(normalizarMes(valores.mes)) === fecha.mes - 1 && Number(valores.anio) === fecha.anio;
}

function validarValoresAranceles(crudos, hoy = new Date()) {
  const tipos = new Set(state.catalogo.map(item => item.tipoUnidad).filter(Boolean));
  if (!tipos.size) throw new Error("No se pudo cargar el catálogo de análisis.");
  const valores = {};
  for (const tipo of tipos) {
    const n = parseNumeroArancel(crudos[tipo]);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`El valor de ${tipo} falta, es inválido o tiene un formato ambiguo.`);
    valores[tipo] = n;
  }
  const mes = normalizarMes(crudos.mes), anio = Number(crudos.anio);
  if (!MESES.includes(mes) || !Number.isInteger(anio) || anio < 1900 || anio > 9999) throw new Error("La hoja no contiene un mes y año válidos.");
  valores.mes = mes[0].toUpperCase() + mes.slice(1);
  valores.anio = anio;
  if (!periodoVigente(valores, hoy)) throw new Error(`La hoja contiene aranceles de ${valores.mes} ${anio}, no del mes actual.`);
  if (crudos.fuente) valores.fuente = String(crudos.fuente);
  if (crudos.fechaVigencia) valores.fechaVigencia = String(crudos.fechaVigencia);
  return valores;
}

function actualizarDisponibilidadAranceles(ok, mensaje, tipo = ok ? "ok" : "error") {
  valoresVerificados = ok;
  motivoBloqueo = ok ? "" : mensaje;
  document.documentElement.dataset.arancelesValidos = String(ok);
  for (const id of ["imprimir", "exportarCsv"]) $(id).disabled = !ok;
  $("reintentarValores").hidden = tipo !== "error";
  $("reintentarValores").disabled = cargandoValores;
  $("avisoEmision").hidden = ok;
  $("avisoEmision").textContent = tipo === "loading" ? "Verificando aranceles. La emisión todavía no está disponible." : "No se puede imprimir ni exportar hasta verificar los valores vigentes.";
  actualizarEstadoDrive(mensaje, tipo);
}

function bloquearAranceles(mensaje, tipo = "error") {
  state.valores = {};
  actualizarDisponibilidadAranceles(false, mensaje, tipo);
  $("periodoValores").textContent = "—";
  $("vigenciaPresupuestoImpresion").textContent = "";
  sincronizarInputsValores();
  filtrarYRenderizar();
  renderPresupuesto();
}

function comprobarVigenciaAranceles() {
  if (valoresVerificados && !periodoVigente(state.valores)) {
    bloquearAranceles("Cambió el mes. Reintentá la conexión para cargar los nuevos aranceles.");
  }
  return valoresVerificados;
}

function permitirEmision() {
  if (comprobarVigenciaAranceles()) return true;
  mostrarAvisoAranceles(motivoBloqueo);
  return false;
}

function aplicarValores(valores, fuenteTexto = "Valores actualizados") {
  state.valores = valores;
  actualizarDisponibilidadAranceles(true, fuenteTexto);
  sincronizarInputsValores();
  $("periodoValores").textContent = `${valores.mes} ${valores.anio}`;
  filtrarYRenderizar();
  renderPresupuesto();
}

function sincronizarInputsValores() {
  [
    "UA",
    "UF",
    "GAVET"
  ].forEach((tipo) => {
    const input =
      $("valor" + tipo);

    if (input) {
      input.value =
        state.valores[tipo] ?? "";
    }
  });
}

function parseCsvLine(line) {
  const out = [];

  let current = "";
  let inQuotes = false;

  for (
    let i = 0;
    i < line.length;
    i++
  ) {
    const ch = line[i];
    const next = line[i + 1];

    if (
      ch === '"' &&
      inQuotes &&
      next === '"'
    ) {
      current += '"';
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (
      ch === "," &&
      !inQuotes
    ) {
      out.push(current.trim());
      current = "";
      continue;
    }

    current += ch;
  }

  out.push(current.trim());

  return out;
}

function parseValoresCsv(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

  if (!lines.length) {
    throw new Error(
      "El CSV está vacío."
    );
  }

  const rows =
    lines.map(parseCsvLine);

  const headers =
    rows[0].map((h) =>
      h.toLowerCase()
    );

  const claveIdx =
    headers.indexOf("clave");

  const valorIdx =
    headers.indexOf("valor");

  if (
    claveIdx === -1 ||
    valorIdx === -1
  ) {
    throw new Error(
      "El CSV debe tener las columnas clave y valor."
    );
  }

  const valores = {};

  rows.slice(1).forEach((row) => {
    const clave =
      String(row[claveIdx] || "")
        .trim();

    const valor =
      String(row[valorIdx] || "")
        .trim();

    if (!clave) {
      return;
    }

    const claveNormalizada =
      clave.toUpperCase();

    if (
      [
        "UA",
        "UF",
        "GAVET",
        "NAFTA",
        "DOLAR"
      ].includes(claveNormalizada)
    ) {
      valores[claveNormalizada] =
        valor;
    } else {
      valores[clave] = valor;
    }
  });

  return valores;
}

function obtenerIdGoogleSheet(url) {
  const match =
    String(url || "").match(
      /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/
    );

  return match
    ? match[1]
    : null;
}

function obtenerGidGoogleSheet(url) {
  const match =
    String(url || "").match(
      /[?#&]gid=(\d+)/
    );

  return match
    ? match[1]
    : "0";
}

function convertirUrlACsv(url) {
  const id =
    obtenerIdGoogleSheet(url);

  if (!id) {
    return url;
  }

  const gid =
    obtenerGidGoogleSheet(url);

  return (
    `https://docs.google.com/spreadsheets/d/${id}` +
    `/export?format=csv&gid=${gid}`
  );
}

function convertirTablaGoogleAValores(
  table
) {
  if (
    !table ||
    !Array.isArray(table.rows) ||
    !table.rows.length
  ) {
    throw new Error(
      "El Google Sheet no devolvió filas. Revisá que esté compartido como lectura pública."
    );
  }

  const matriz =
    table.rows.map((row) => {
      return (row.c || []).map(
        (cell) => {
          if (!cell) {
            return "";
          }

          return (
            typeof cell.v === "number" ? cell.v : (cell.v ?? cell.f ?? "")
          );
        }
      );
    });

  const encabezados =
    matriz[0].map((x) =>
      String(x)
        .trim()
        .toLowerCase()
    );

  let claveIdx =
    encabezados.indexOf("clave");

  let valorIdx =
    encabezados.indexOf("valor");

  let inicio = 1;

  if (
    claveIdx === -1 ||
    valorIdx === -1
  ) {
    claveIdx = 0;
    valorIdx = 1;
    inicio = 0;
  }

  const valores = {};

  matriz
    .slice(inicio)
    .forEach((row) => {
      const clave =
        String(
          row[claveIdx] || ""
        ).trim();

      const valor = typeof row[valorIdx] === "number" ? row[valorIdx] : String(row[valorIdx] ?? "").trim();

      if (!clave) {
        return;
      }

      const claveNormalizada =
        clave.toUpperCase();

      if (
        [
          "UA",
          "UF",
          "GAVET",
          "NAFTA",
          "DOLAR"
        ].includes(
          claveNormalizada
        )
      ) {
        valores[
          claveNormalizada
        ] = valor;
      } else {
        valores[clave] =
          valor;
      }
    });

  return valores;
}

function cargarGoogleSheetPorJsonp(
  url
) {
  return new Promise(
    (resolve, reject) => {
      const id =
        obtenerIdGoogleSheet(url);

      if (!id) {
        reject(
          new Error(
            "No parece ser una URL de Google Sheets."
          )
        );

        return;
      }

      const gid =
        obtenerGidGoogleSheet(url);

      const callbackName =
        "__sheetCallback_" +
        Date.now();

      const script =
        document.createElement(
          "script"
        );

      const timeout =
        window.setTimeout(() => {
          cleanup();

          reject(
            new Error(
              "Google Sheets no respondió. Verificá permisos del archivo."
            )
          );
        }, 12000);

      function cleanup() {
        window.clearTimeout(
          timeout
        );

        delete window[
          callbackName
        ];

        script.remove();
      }

      window[callbackName] = (
        data
      ) => {
        try {
          const valores =
            convertirTablaGoogleAValores(
              data.table
            );

          cleanup();
          resolve(valores);
        } catch (error) {
          cleanup();
          reject(error);
        }
      };

      script.onerror = () => {
        cleanup();

        reject(
          new Error(
            "No se pudo conectar con Google Sheets."
          )
        );
      };

      script.src =
        `https://docs.google.com/spreadsheets/d/${id}` +
        `/gviz/tq?gid=${gid}` +
        `&tqx=responseHandler:${callbackName}`;

      document.body.appendChild(
        script
      );
    }
  );
}

async function cargarValoresDesdeDrive() {
  if (cargandoValores) return;
  cargandoValores = true;
  bloquearAranceles("Leyendo valores vigentes...", "loading");
  try {
    let valores;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(convertirUrlACsv(GOOGLE_SHEET_URL), { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`No se pudo leer CSV (${response.status}).`);
      valores = validarValoresAranceles(parseValoresCsv(await response.text()));
    } catch (errorCsv) {
      clearTimeout(timeout);
      try {
        valores = validarValoresAranceles(await cargarGoogleSheetPorJsonp(GOOGLE_SHEET_URL));
      } catch (errorJsonp) {
        console.warn("Lectura CSV:", errorCsv);
        throw errorJsonp;
      }
    } finally {
      clearTimeout(timeout);
    }
    aplicarValores(valores, "Valores vigentes cargados correctamente" + (valores.fuente ? " - " + valores.fuente : "") + ".");
  } catch (error) {
    console.error(error);
    bloquearAranceles(`No se pudieron verificar los aranceles. ${error.message}`);
  } finally {
    cargandoValores = false;
    $("reintentarValores").disabled = false;
  }
}

function normalizarMes(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .trim()
    .toLowerCase();
}

function mostrarAvisoAranceles(mensaje = motivoBloqueo) {
  const aviso = $("avisoAranceles");
  if (!aviso) return;
  aviso.querySelector("p").textContent = mensaje + " No se puede imprimir ni exportar.";
  aviso.classList.remove("hidden");
}

function cerrarAvisoAranceles() {
  const aviso =
    $("avisoAranceles");

  if (!aviso) {
    return;
  }

  aviso.classList.add(
    "hidden"
  );
}

function mostrarAvisoLaboratorio() {
  const aviso =
    $("avisoLaboratorio");

  if (!aviso) {
    return;
  }

  aviso.classList.remove(
    "hidden"
  );
}

function cerrarAvisoLaboratorio() {
  const aviso =
    $("avisoLaboratorio");

  if (!aviso) {
    return;
  }

  aviso.classList.add(
    "hidden"
  );

  const selector = $("laboratorioSeleccionado");
  if (selector?.value === "Otros") $("uresaSeleccionada")?.focus();
  else selector?.focus();
}

function mostrarAvisoPresupuestoVacio() {
  const aviso =
    $("avisoPresupuestoVacio");

  if (!aviso) {
    return;
  }

  aviso.classList.remove(
    "hidden"
  );
}

function cerrarAvisoPresupuestoVacio() {
  const aviso =
    $("avisoPresupuestoVacio");

  if (!aviso) {
    return;
  }

  aviso.classList.add(
    "hidden"
  );

  $("codigoBusqueda")
    ?.focus();
}

function actualizarVigenciaPresupuesto() {
  const vigencia =
    $("vigenciaPresupuestoImpresion");

  if (!vigencia) {
    return;
  }

  const mes = normalizarMes(state.valores.mes);
  const indiceMes = MESES.indexOf(mes);

  const anio =
    Number(state.valores.anio);

  if (
    indiceMes === -1 ||
    !Number.isInteger(anio)
  ) {
    vigencia.textContent = "";
    return;
  }

  const ultimoDia =
    new Date(
      anio,
      indiceMes + 1,
      0
    ).getDate();

  vigencia.textContent =
    `Presupuesto válido hasta el ${ultimoDia} de ${mes} de ${anio}`;
}

function destinoPresupuestoValido() {
  const destino = $("laboratorioSeleccionado")?.value;
  return Boolean(destino && (destino !== "Otros" || $("uresaSeleccionada")?.value));
}

function actualizarSelectorUresa() {
  const otros = $("laboratorioSeleccionado").value === "Otros";
  $("campoUresa").style.display = otros ? "" : "none";
  $("uresaSeleccionada").disabled = !otros;
  if (!otros) $("uresaSeleccionada").value = "";
}

function init() {
  $("reintentarValores").addEventListener("click", cargarValoresDesdeDrive);
  window.addEventListener("focus", comprobarVigenciaAranceles);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) comprobarVigenciaAranceles(); });
  setInterval(comprobarVigenciaAranceles, 60000);
  window.addEventListener("beforeprint", () => {
    if (comprobarVigenciaAranceles()) actualizarVigenciaPresupuesto();
  });
  $("laboratorioSeleccionado").addEventListener("change", actualizarSelectorUresa);
  actualizarSelectorUresa();
  const cerrarAvisoBtn =
    $("cerrarAvisoAranceles");

  if (cerrarAvisoBtn) {
    cerrarAvisoBtn.addEventListener(
      "click",
      cerrarAvisoAranceles
    );
  }

  $("aceptarAvisoAranceles")
    ?.addEventListener(
      "click",
      cerrarAvisoAranceles
    );

  const cerrarAvisoLaboratorioBtn =
    $("cerrarAvisoLaboratorio");

  if (cerrarAvisoLaboratorioBtn) {
    cerrarAvisoLaboratorioBtn.addEventListener(
      "click",
      cerrarAvisoLaboratorio
    );
  }

  $("aceptarAvisoLaboratorio")
    ?.addEventListener(
      "click",
      cerrarAvisoLaboratorio
    );

  const cerrarAvisoPresupuestoVacioBtn =
    $("cerrarAvisoPresupuestoVacio");

  if (cerrarAvisoPresupuestoVacioBtn) {
    cerrarAvisoPresupuestoVacioBtn.addEventListener(
      "click",
      cerrarAvisoPresupuestoVacio
    );
  }

  $("aceptarAvisoPresupuestoVacio")
    ?.addEventListener(
      "click",
      cerrarAvisoPresupuestoVacio
    );

  $("totalCatalogo").textContent =
    state.catalogo.length;

  $("periodoValores").textContent = "—";

  sincronizarInputsValores();

  $("codigoBusqueda")
    .addEventListener(
      "input",
      filtrarYRenderizar
    );

  $("filtroAnexo")
    .addEventListener(
      "change",
      filtrarYRenderizar
    );

  $("limpiarBusqueda")
    .addEventListener(
      "click",
      () => {
        $("codigoBusqueda").value =
          "";

        $("filtroAnexo").value =
          "TODOS";

        filtrarYRenderizar();
      }
    );

  document
    .querySelectorAll(".chip")
    .forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          $("codigoBusqueda").value =
            btn.dataset.code;

          filtrarYRenderizar();

          $("codigoBusqueda").focus();
        }
      );
    });

  $("vaciarPresupuesto")
    .addEventListener(
      "click",
      () => {
        state.presupuesto = [];
        $("formCliente").reset();
        $("datosClienteImpresion").replaceChildren();
        renderPresupuesto();
      }
    );

  $("exportarCsv")
    .addEventListener(
      "click",
      exportarCSV
    );

  
$("imprimir").addEventListener("click", () => {
  if (!permitirEmision()) return;
  if (!state.presupuesto.length) {
    mostrarAvisoPresupuestoVacio();
    return;
  }

  const selectorLaboratorio = $("laboratorioSeleccionado");
  const laboratorio = selectorLaboratorio?.value || "";

  if (!destinoPresupuestoValido()) {
    mostrarAvisoLaboratorio();
    return;
  }

  const tituloImpresion = $("tituloPresupuestoImpresion");

  actualizarVigenciaPresupuesto();

  
    if (tituloImpresion) {
      if (laboratorio === "Otros") {
        tituloImpresion.textContent =
          `Presupuesto Salud Ambiental - URESA ${$("uresaSeleccionada").value}`;
      } else {
        tituloImpresion.textContent =
          `Presupuesto: Laboratorio Regional de Salud Ambiental ${laboratorio}`;
      }
    }



  const dialogo = $("dialogoCliente");
  const formulario = $("formCliente");
  formulario.elements.fecha.value = fechaArgentina().iso;
  dialogo.showModal();
});

$("cancelarCliente").addEventListener("click", () => $("dialogoCliente").close());
$("formCliente").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!permitirEmision()) {
    $("dialogoCliente").close();
    return;
  }
  const form = event.currentTarget;
  form.elements.fecha.value = fechaArgentina().iso;
  actualizarVigenciaPresupuesto();
  const datos = new FormData(form);
  if (!state.presupuesto.length || !destinoPresupuestoValido()) {
    $("dialogoCliente").close();
    return;
  }
  const cont = $("datosClienteImpresion");
  cont.replaceChildren();
  const agregar = (etiqueta, valor) => {
    if (!valor || !valor.trim()) return;
    const fila = document.createElement("div");
    const nombre = document.createElement("strong");
    nombre.textContent = etiqueta + ": ";
    fila.append(nombre, document.createTextNode(valor.trim()));
    cont.append(fila);
  };
  agregar("Cliente", datos.get("cliente"));
  agregar("CUIT / CUIL / DNI", datos.get("identificacion"));
  agregar("Domicilio", [datos.get("domicilio"), datos.get("localidad")].map(v => v.trim()).filter(Boolean).join(", "));
  agregar("Teléfono", datos.get("telefono"));
  agregar("E-mail", datos.get("email"));
  agregar("Presupuesto N.º", datos.get("numero"));
  agregar("Fecha de emisión", datos.get("fecha").split("-").reverse().join("/"));
  const fuente = Number(datos.get("fuente"));
  document.documentElement.style.setProperty("--budget-print-font", (fuente >= 8 && fuente <= 12 ? fuente : 10) + "pt");
  $("dialogoCliente").close();
  window.print();
});



  filtrarYRenderizar();
  renderPresupuesto();
  cargarValoresDesdeDrive();
}

function filtrarYRenderizar() {
  const texto =
    $("codigoBusqueda")
      .value
      .trim();

  const q =
    normalizarCodigo(texto);
  const qTexto = normalizarMes(texto);

  const anexo =
    $("filtroAnexo").value;

  if (!qTexto) {
    renderResultados([], {
      estado: "inicial"
    });

    return;
  }

  const resultados =
    state.catalogo.filter(
      (item) => {
        const matchCodigo =
          Boolean(q) && item.codigoNormalizado.includes(q);
        const matchDescripcion = normalizarMes(item.descripcion).includes(qTexto);

        const matchAnexo =
          anexo === "TODOS" ||
          item.anexo === anexo;

        return (
          (matchCodigo || matchDescripcion) &&
          matchAnexo
        );
      }
    );

  resultados.sort(
    (a, b) => {
      const aExacto =
        a.codigoNormalizado === q
          ? 0
          : 1;

      const bExacto =
        b.codigoNormalizado === q
          ? 0
          : 1;

      const aInicio =
        a.codigoNormalizado
          .startsWith(q)
          ? 0
          : 1;

      const bInicio =
        b.codigoNormalizado
          .startsWith(q)
          ? 0
          : 1;

      return (
        aExacto -
          bExacto ||
        aInicio -
          bInicio ||
        a.codigoNormalizado
          .localeCompare(
            b.codigoNormalizado
          )
      );
    }
  );

  renderResultados(
    resultados,
    {
      estado: "busqueda",
      texto
    }
  );
}

function renderResultados(
  resultados,
  meta
) {
  const tbody =
    $("tablaResultados");

  const contador =
    $("contadorResultados");

  if (
    meta.estado ===
    "inicial"
  ) {
    $("textoResultados")
      .textContent =
      "Sin búsqueda activa";

    $("ayudaResultados")
      .textContent =
      "Escribí parte del código para filtrar los análisis del Excel.";

    contador.textContent =
      "0 resultados";

    tbody.innerHTML = `
      <tr>
        <td
          colspan="8"
          class="empty"
        >
          No se ha encontrado nada todavía.
        </td>
      </tr>
    `;

    return;
  }

  $("textoResultados")
    .textContent =
    `Filtro aplicado: ${meta.texto}`;

  $("ayudaResultados")
    .textContent =
    "Se muestran los códigos coincidentes. Usá el botón Agregar solo en los análisis que necesitás.";

  contador.textContent =
    `${resultados.length} resultado${
      resultados.length === 1
        ? ""
        : "s"
    }`;

  if (!resultados.length) {
    tbody.innerHTML = `
      <tr>
        <td
          colspan="8"
          class="empty"
        >
          No encontré códigos coincidentes.
          Probá sin espacios:
          por ejemplo FA1, MR10, CA3.
        </td>
      </tr>
    `;

    return;
  }

  tbody.innerHTML =
    resultados
      .map((item) => {
        const precio =
          subtotalItem(
            item,
            1
          );

        const id =
          item.idInterno;

        return `
          <tr>
            <td>
              <span class="code">
                ${escapeHtml(item.codigo)}
              </span>

              <br>

              <span class="muted small">
                Fila ${item.filaExcel || "-"}
              </span>
            </td>

            <td class="description">
              ${escapeHtml(item.descripcion)}

              <br>

              <span class="muted small">
                ${escapeHtml(item.categoria || "")}
              </span>
            </td>

            <td>
              ${escapeHtml(item.anexo || "")}
            </td>

            <td>
              ${escapeHtml(item.tipoUnidad || "")}
            </td>

            <td>
              ${Number(item.unidades || 0)
                .toLocaleString("es-AR")}
            </td>

            <td class="price">
              ${formatearImporte(precio)}
            </td>

            <td>
              <input
                class="qty"
                id="qty-${id}"
                type="number"
                min="1"
                step="1"
                value="1"
              >
            </td>

            <td>
              <button
                class="add-btn"
                type="button"
                onclick="agregarItem('${id}')"
              >
                Agregar
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
}

// Conserva el mínimo de 1, pero rechaza cantidades fraccionarias mayores.
function normalizarCantidad(valor) {
  const numero = Number(valor || 1);
  if (!Number.isFinite(numero)) return null;

  const cantidad = Math.max(1, numero);
  return Number.isSafeInteger(cantidad) ? cantidad : null;
}

function avisarCantidadInvalida(input, mensaje = "La cantidad debe ser un número entero (sin decimales).") {
  const dialogo = $("avisoCantidad");
  $("mensajeAvisoCantidad").textContent = mensaje;

  if (dialogo.open) return;

  dialogo.addEventListener("close", () => {
    if (input?.isConnected) input.focus();
  }, { once: true });

  dialogo.showModal();
}

function agregarItem(idInterno) {
  const item =
    state.catalogo.find(
      (x) =>
        x.idInterno === idInterno
    );

  if (!item) {
    return;
  }

  const input =
    $("qty-" + idInterno);

  const cantidad = normalizarCantidad(input?.value);

  if (cantidad === null) {
    avisarCantidadInvalida(input);
    return;
  }

  const existente =
    state.presupuesto.find(
      (x) =>
        x.idInterno === idInterno
    );

  if (existente) {
    const nuevaCantidad = existente.cantidad + cantidad;

    if (!Number.isSafeInteger(nuevaCantidad)) {
      avisarCantidadInvalida(input, "La cantidad acumulada supera el límite permitido.");
      return;
    }

    existente.cantidad = nuevaCantidad;
  } else {
    state.presupuesto.push({
      ...item,
      cantidad
    });
  }

  renderPresupuesto();
}

window.agregarItem =
  agregarItem;

function renderPresupuesto() {
  const cont =
    $("listaPresupuesto");

  if (
    !state.presupuesto.length
  ) {
    cont.innerHTML =
      '<div class="empty-box">Todavía no agregaste análisis.</div>';

    $("totalPresupuesto")
      .textContent =
      formatearImporte(0);

    return;
  }

  const filasImpresion =
    state.presupuesto
      .map((item) => {
        const precioUnitario =
          subtotalItem(item, 1);
        const subtotal =
          subtotalItem(
            item,
            item.cantidad
          );

        return `
          <tr>
            <td class="print-code">
              ${escapeHtml(item.codigo)}
            </td>

            <td class="print-analysis">
              <strong>
                ${escapeHtml(item.descripcion)}
              </strong>
            </td>

            <td class="print-number print-quantity">
              ${item.cantidad}
            </td>

            <td class="print-number">
              ${formatearImporte(
                precioUnitario
              )}
            </td>

            <td class="print-number print-subtotal">
              ${formatearImporte(subtotal)}
            </td>
          </tr>
        `;
      })
      .join("");

  const tarjetasPresupuesto =
    state.presupuesto
      .map((item, idx) => {
        const subtotal =
          subtotalItem(
            item,
            item.cantidad
          );

        return `
          <article class="budget-item">
            <div class="budget-top">
              <strong>
                ${escapeHtml(item.codigo)}
              </strong>

              <strong>
                ${formatearImporte(subtotal)}
              </strong>
            </div>

            
            <div class="budget-meta">
              ${escapeHtml(item.descripcion)}

              <br>

              ${item.unidades}
              ${escapeHtml(item.tipoUnidad)}

              ×

              ${formatearImporte(
                valorUnidad(
                  item.tipoUnidad
                )
              )}

              <div class="print-quantity-only">
                Cantidad: ${item.cantidad}
              </div>
            </div>


            <div class="budget-controls">
              <label class="field">
                <span>Cantidad</span>

                <input
                  type="number"
                  min="1"
                  step="1"
                  value="${item.cantidad}"
                  onchange="cambiarCantidad(${idx}, this)"
                >
              </label>

              <button
                class="remove"
                type="button"
                onclick="quitarItem(${idx})"
              >
                Quitar
              </button>
            </div>
          </article>
        `;
      })
      .join("");

  cont.innerHTML = `
    <div
      class="print-budget-table"
      aria-hidden="true"
    >
      <table>
        <colgroup>
          <col class="print-col-code">
          <col class="print-col-analysis">
          <col class="print-col-quantity">
          <col class="print-col-price">
          <col class="print-col-subtotal">
        </colgroup>

        <thead>
          <tr>
            <th>Código</th>
            <th>Análisis / referencia</th>
            <th class="print-number">Cant.</th>
            <th class="print-number">Precio unitario</th>
            <th class="print-number">Subtotal</th>
          </tr>
        </thead>

        <tbody>
          ${filasImpresion}
        </tbody>
      </table>
    </div>

    ${tarjetasPresupuesto}
  `;

  const total =
    state.presupuesto.reduce(
      (acc, item) => {
        return (
          acc +
          subtotalItem(
            item,
            item.cantidad
          )
        );
      },
      0
    );

  $("totalPresupuesto")
    .textContent =
    formatearImporte(total);
}

function cambiarCantidad(
  idx,
  input
) {
  const item = state.presupuesto[idx];
  if (!item) return;

  const cantidad = normalizarCantidad(input.value);

  if (cantidad === null) {
    input.value = String(item.cantidad);
    avisarCantidadInvalida(input);
    return;
  }

  item.cantidad = cantidad;
  renderPresupuesto();
}

window.cambiarCantidad =
  cambiarCantidad;

function quitarItem(idx) {
  state.presupuesto.splice(
    idx,
    1
  );

  renderPresupuesto();
}

window.quitarItem =
  quitarItem;

function exportarCSV() {
  if (!permitirEmision()) return;
  if (
    !state.presupuesto.length
  ) {
    mostrarAvisoPresupuestoVacio();

    return;
  }

  if (!destinoPresupuestoValido()) {
    mostrarAvisoLaboratorio();

    return;
  }

  // CSV para Excel con configuración regional de Argentina:
  // coma decimal, sin separadores de miles ni residuos de coma flotante.
  const numeroCsv = new Intl.NumberFormat("es-AR", {
    useGrouping: false,
    maximumFractionDigits: 20
  });

  const importeCsv = new Intl.NumberFormat("es-AR", {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const rows = [
    [
      "Codigo",
      "Descripcion",
      "Anexo",
      "TipoUnidad",
      "Unidades",
      "Cantidad",
      "ValorUnidad",
      "Subtotal"
    ]
  ];

  state.presupuesto.forEach(
    (item) => {
      rows.push([
        item.codigo,
        item.descripcion,
        item.anexo,
        item.tipoUnidad,
        numeroCsv.format(item.unidades),
        item.cantidad,
        numeroCsv.format(valorUnidad(item.tipoUnidad)),
        importeCsv.format(subtotalItem(item, item.cantidad))
      ]);
    }
  );

  const total =
    state.presupuesto.reduce(
      (acc, item) => {
        return (
          acc +
          subtotalItem(
            item,
            item.cantidad
          )
        );
      },
      0
    );

  rows.push([
    "TOTAL",
    "",
    "",
    "",
    "",
    "",
    "",
    importeCsv.format(total)
  ]);

  const csv =
    rows
      .map((row) =>
        row
          .map((value) =>
            `"${String(value)
              .replaceAll(
                '"',
                '""'
              )}"`
          )
          .join(";")
      )
      .join("\n");

  const blob =
    new Blob(
      ["\uFEFF", csv],
      {
        type:
          "text/csv;charset=utf-8"
      }
    );

  const link =
    document.createElement(
      "a"
    );

  const url =
    URL.createObjectURL(blob);

  link.href = url;

  link.download =
    "presupuesto-aranceles.csv";

  document.body.appendChild(
    link
  );

  link.click();

  link.remove();

  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );
}

init();
