// ============================================================
//  Transformación del resultado de la consulta (pura, sin BD)
//
//  Entrada: { fields: [{name, dataTypeID}], rows: [[...]] } (pg con rowMode 'array')
//  Salida:  { columnas: [{nombre, tipo}], filas: [[...]], meta: [{gerenciaId, ...}] }
//  Las columnas cuyo nombre empieza con "_" son internas: van a `meta`, nunca a `filas`.
// ============================================================

const TIPOS_NUM   = new Set([20, 21, 23, 700, 701, 1700]);
const TIPOS_FECHA = new Set([1082, 1114, 1184]);

const META = {
  _solicitante_usuario: 'solicitanteUsuario',
  _creador_usuario: 'creadorUsuario',
  _sol_gerencia_id: 'solGerenciaId',
  _sol_gerencia_nombre: 'solGerenciaNombre',
  _gerencia_sc_id: 'gerenciaScId',
  _departamento_codigo: 'departamentoCodigo',
};

function tipoDe(field) {
  if (TIPOS_NUM.has(field.dataTypeID)) return 'num';
  if (TIPOS_FECHA.has(field.dataTypeID)) return 'fecha';
  if (/^FECHA/i.test(field.name)) return 'fecha';
  return 'texto';
}

/** Normaliza a 'YYYY-MM-DD'; acepta Date, 'YYYY-MM-DD...', 'YYYYMMDD...'. Si no reconoce, devuelve el valor. */
function normFecha(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v)) return null;
    const p = n => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return s;
}

function normNum(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function transformar(result) {
  const fields = result.fields || [];
  const visibles = [];   // [{idx, nombre, tipo}]
  const internas = [];   // [{idx, clave}]
  fields.forEach((f, idx) => {
    if (f.name.startsWith('_')) {
      if (META[f.name]) internas.push({ idx, clave: META[f.name] });
    } else {
      visibles.push({ idx, nombre: f.name, tipo: tipoDe(f) });
    }
  });

  const filas = new Array(result.rows.length);
  const meta  = new Array(result.rows.length);
  result.rows.forEach((row, i) => {
    filas[i] = visibles.map(c => {
      const v = row[c.idx];
      if (c.tipo === 'num') return normNum(v);
      if (c.tipo === 'fecha') return normFecha(v);
      return v == null ? null : String(v);
    });
    const m = {};
    for (const c of internas) m[c.clave] = row[c.idx] == null ? null : row[c.idx];
    meta[i] = m;
  });

  return {
    columnas: visibles.map(c => ({ nombre: c.nombre, tipo: c.tipo })),
    filas,
    meta,
  };
}

module.exports = { transformar, normFecha, normNum, tipoDe };
