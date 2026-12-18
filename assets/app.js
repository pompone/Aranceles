const GOOGLE_SHEET_URL =
  "https://docs.google.com/spreadsheets/d/1gQmH3CKwISJKg4YUGKuEMgjG_HZRETM85JzdP7sNjjE/edit?usp=sharing";

const MODO_PRUEBA_AVISO = false;

const state = {
  catalogo: Array.isArray(window.CATALOGO_INICIAL)
    ? window.CATALOGO_INICIAL.map((item, index) => ({
        ...item,
        idInterno: `item-${index}`
      }))
    : [],

  valores: {
    ...(window.VALORES_INICIALES || {})
  },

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
  return Number(state.valores[tipo] || 0);
}

function subtotalItem(item, cantidad = 1) {
  return (
    Number(item.unidades || 0) *
    valorUnidad(item.tipoUnidad) *
    Number(cantidad || 0)
  );
}

function aplicarValores(
  nuevosValores,
  fuenteTexto = "Valores actualizados"
) {
  const camposNumericos = [
    "UA",
    "UF",
    "GAVET",
    "NAFTA",
    "DOLAR"
  ];

  camposNumericos.forEach((campo) => {
    if (
      nuevosValores[campo] !== undefined &&
      nuevosValores[campo] !== ""
    ) {
      state.valores[campo] =
        Number(
          String(nuevosValores[campo]).replace(",", ".")
        ) || 0;
    }
  });

  [
    "mes",
    "anio",
    "fechaVigencia",
    "fuente"
  ].forEach((campo) => {
    if (
      nuevosValores[campo] !== undefined &&
      nuevosValores[campo] !== ""
    ) {
      state.valores[campo] = nuevosValores[campo];
    }
  });

  sincronizarInputsValores();

  const periodo =
    `${state.valores.mes || ""} ${state.valores.anio || ""}`
      .trim();

  $("periodoValores").textContent =
    periodo || "Valores";

  actualizarEstadoDrive(fuenteTexto, "ok");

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
        state.valores[tipo] ?? 0;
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
            cell.f ??
            cell.v ??
            ""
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

      const valor =
        String(
          row[valorIdx] || ""
        ).trim();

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
  const urlOriginal =
    GOOGLE_SHEET_URL;

  try {
    actualizarEstadoDrive("Leyendo valores vigentes...", "loading");

    let valores;

    try {
      const csvUrl =
        convertirUrlACsv(
          urlOriginal
        );

      const response =
        await fetch(csvUrl, {
          cache: "no-store"
        });

      if (!response.ok) {
        throw new Error(
          `No se pudo leer CSV (${response.status}).`
        );
      }

      const csv =
        await response.text();

      valores =
        parseValoresCsv(csv);
    } catch (_) {
      valores =
        await cargarGoogleSheetPorJsonp(
          urlOriginal
        );
    }

    aplicarValores(
      valores,

      `Valores vigentes cargados correctamente${
        valores.fuente
          ? " - " +
            valores.fuente
          : ""
      }.`
    );

    verificarActualizacionAranceles();
  } catch (error) {
    console.error(error);

    actualizarEstadoDrive(
      "No se pudo leer Google Sheet. Se usan los valores cargados por defecto.",
      "error"
      );

    sincronizarInputsValores();
    renderPresupuesto();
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

function nombreMesActual() {
  const meses = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre"
  ];

  const hoy =
    new Date();

  return meses[
    hoy.getMonth()
  ];
}

function verificarActualizacionAranceles() {
  const hoy =
    new Date();

  const diaActual =
    hoy.getDate();

  const mesActual =
    normalizarMes(
      nombreMesActual()
    );

  const mesLeido =
    normalizarMes(
      state.valores.mes
    );

  const estaEnPrimerosDias =
    MODO_PRUEBA_AVISO ||
    diaActual < 5;

  const mesNoActualizado =
    mesLeido &&
    mesLeido !== mesActual;

  if (
    estaEnPrimerosDias &&
    mesNoActualizado
  ) {
    mostrarAvisoAranceles();
  }
}

function mostrarAvisoAranceles() {
  const aviso =
    $("avisoAranceles");

  if (!aviso) {
    return;
  }

  aviso.classList.remove(
    "hidden"
  );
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

  const meses = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre"
  ];

  const mes =
    normalizarMes(
      state.valores.mes
    );

  const indiceMes =
    meses.indexOf(mes);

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

  $("periodoValores").textContent =
    `${state.valores.mes || ""} ${state.valores.anio || ""}`
      .trim() ||
    "Valores";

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
  const ahora = new Date();
  formulario.elements.fecha.value = [ahora.getFullYear(), String(ahora.getMonth()+1).padStart(2,"0"), String(ahora.getDate()).padStart(2,"0")].join("-");
  dialogo.showModal();
});

$("cancelarCliente").addEventListener("click", () => $("dialogoCliente").close());
$("formCliente").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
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

  const anexo =
    $("filtroAnexo").value;

  if (!q) {
    renderResultados([], {
      estado: "inicial"
    });

    return;
  }

  const resultados =
    state.catalogo.filter(
      (item) => {
        const matchCodigo =
          item.codigoNormalizado
            .includes(q);

        const matchAnexo =
          anexo === "TODOS" ||
          item.anexo === anexo;

        return (
          matchCodigo &&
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
              ${money.format(precio)}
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
      money.format(0);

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
              ${money.format(
                precioUnitario
              )}
            </td>

            <td class="print-number print-subtotal">
              ${money.format(subtotal)}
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
                ${money.format(subtotal)}
              </strong>
            </div>

            
            <div class="budget-meta">
              ${escapeHtml(item.descripcion)}

              <br>

              ${item.unidades}
              ${escapeHtml(item.tipoUnidad)}

              ×

              ${money.format(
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
    money.format(total);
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
  if (
    !state.presupuesto.length
  ) {
    mostrarAvisoPresupuestoVacio();

    return;
  }

  const laboratorio =
    $("laboratorioSeleccionado")
      ?.value || "";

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
