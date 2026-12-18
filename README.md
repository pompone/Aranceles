# Aranceles de laboratorio — Salud Ambiental

## Visitas mensuales

El recuadro «Valores del mes» muestra un total de visitas por mes calendario
de Argentina. Cuenta una visita por sesión de pestaña y mes. Actualiza el
total al entrar o volver a la página. Empieza a contar desde la activación.

En Firebase, proyecto **aranceles-visitantes**, abrir **Realtime Database →
Reglas**. Incorporar el siguiente bloque como una entrada dentro del objeto
`rules` existente y publicar las reglas. Conservar `presence` y las demás
entradas actuales:

```json
{
  "visitasMensuales": {
    "aranceles": {
      "$mes": {
        ".read": "$mes.matches(/^[0-9]{4}-(0[1-9]|1[0-2])$/)",
        ".write": "$mes.matches(/^[0-9]{4}-(0[1-9]|1[0-2])$/) && newData.isNumber() && ((!data.exists() && newData.val() === 1) || (data.isNumber() && newData.val() === data.val() + 1))"
      }
    }
  }
}
```

La página solo guarda un número agregado. Como el formulario es público, los
totales son orientativos. Estas reglas limitan cada escritura a sumar una
visita si las reglas de las rutas superiores no conceden acceso más amplio.

## Funcionalidades

- Catálogo de análisis y servicios con búsqueda por código o descripción y filtro por anexo.
- Presupuestos con cantidades enteras, cálculo automático y selección de destino.
- Plantillas locales por navegador (solo análisis y cantidades, sin datos del cliente ni precios).
- Exportación CSV con formato decimal argentino e impresión o PDF con datos opcionales del cliente.
- Aplicación web progresiva (PWA), modo claro/oscuro y recorrido de ayuda.

## Valores mensuales y emisión

La aplicación consulta el Google Sheet configurado en `assets/app.js`, mediante CSV y, si falla o es ambiguo, JSONP. La hoja debe permitir lectura pública y tener edición restringida a los responsables.

Formato recomendado: columnas `clave` y `valor`, con las claves UA, UF, GAVET, mes y anio. Los valores de las unidades deben ser números positivos; deben corresponder al mes y año vigentes en Argentina. Se recomienda usar celdas numéricas y evitar separadores de miles. La clave fuente es opcional.

Sin conexión, ante una respuesta incompleta, inválida o de otro mes/año, el catálogo y las plantillas siguen disponibles, pero los precios se ocultan y se bloquea la emisión (CSV e impresión/PDF). El botón Reintentar conexión permite consultar nuevamente la hoja. No se aplican precios de ejemplo ni períodos de gracia. El Service Worker no almacena respuestas de Google Sheets.

El archivo `data/valores-drive.csv` es exclusivamente una muestra histórica; no se utiliza como fuente de producción.

## Desarrollo local

```bash
python -m http.server 8000
```

Abrir http://localhost:8000. Para emitir presupuestos se requiere una conexión con la fuente de valores vigente.
