// ============================================================
//  Vistas guardadas por usuario del Circuito de compras
//
//  Tabla web.circuito_compras_vistas (ver sql/CIRCUITO_COMPRAS_DDL.sql):
//  una fila por (usuario, nombre), con la vista en jsonb y la marca "inicial".
//  - Solo escribe en el schema web de la intranet, nunca en tablas del ERP.
//  - Todo lo que llega del navegador se valida y se reconstruye (no se guarda tal cual).
//  - El usuario sale siempre del token (req.user.username), nunca del pedido.
// ============================================================

const MAX_VISTAS = 30;
const RAPIDOS = ['urgentes', 'sinOc', 'pendRecepcion', 'vencidas'];
const NOMBRES_PROHIBIDOS = new Set(['__proto__', 'constructor', 'prototype']);
const TABLA = 'web.circuito_compras_vistas';

class ErrorVista extends Error {}

const esTexto = (v, max) => typeof v === 'string' && v.length <= max;
const esNumero = v => typeof v === 'number' && Number.isFinite(v);
const normUsuario = u => String(u == null ? '' : u).trim().toLowerCase();

function validarNombre(nombre) {
  if (typeof nombre !== 'string') throw new ErrorVista('Nombre de vista inválido');
  const n = nombre.trim();
  if (!n) throw new ErrorVista('La vista necesita un nombre');
  if (n.length > 60) throw new ErrorVista('El nombre puede tener hasta 60 caracteres');
  if (/[\u0000-\u001f\u007f]/.test(n) || NOMBRES_PROHIBIDOS.has(n)) throw new ErrorVista('Nombre de vista inválido');
  return n;
}

function validarValorFiltro(v) {
  if (v == null) return null;
  if (esTexto(v, 500) || esNumero(v)) return v;
  if (Array.isArray(v) && v.length <= 300 && v.every(x => x == null || esTexto(x, 300) || esNumero(x))) return [...v];
  throw new ErrorVista('Filtro inválido');
}

/** Devuelve una copia limpia de la vista o lanza ErrorVista */
function validarVista(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ErrorVista('Vista inválida');
  const { columnas, filtros = [], orden = [], rapidos = [], busqueda = '', agrupar = '' } = v;

  if (!Array.isArray(columnas) || columnas.length > 200 || !columnas.every(c => esTexto(c, 100))) {
    throw new ErrorVista('Columnas inválidas');
  }
  if (!Array.isArray(filtros) || filtros.length > 200) throw new ErrorVista('Filtros inválidos');
  if (!Array.isArray(orden) || orden.length > 10) throw new ErrorVista('Orden inválido');
  if (!Array.isArray(rapidos) || !rapidos.every(r => RAPIDOS.includes(r))) throw new ErrorVista('Filtros rápidos inválidos');
  if (!esTexto(busqueda, 200)) throw new ErrorVista('Búsqueda inválida');
  if (!esTexto(agrupar, 100)) throw new ErrorVista('Agrupado inválido');

  return {
    columnas: [...columnas],
    filtros: filtros.map(f => {
      if (!f || typeof f !== 'object' || !esTexto(f.col, 100)) throw new ErrorVista('Filtro inválido');
      return { col: f.col, valor: validarValorFiltro(f.valor) };
    }),
    orden: orden.map(o => {
      if (!o || !esTexto(o.col, 100) || !['asc', 'desc'].includes(o.dir)) throw new ErrorVista('Orden inválido');
      return { col: o.col, dir: o.dir };
    }),
    rapidos: [...new Set(rapidos)],
    busqueda,
    agrupar,
  };
}

/**
 * @param {import('pg').Pool} pool pool de la intranet (config/db.js)
 */
function crearAlmacen(pool) {
  async function leerCon(db, usuario) {
    const r = await db.query(
      `SELECT nombre, vista, inicial FROM ${TABLA} WHERE usuario = $1 ORDER BY nombre`,
      [normUsuario(usuario)]);
    const vistas = {};
    let inicial = null;
    for (const row of r.rows) {
      if (NOMBRES_PROHIBIDOS.has(row.nombre)) continue;
      vistas[row.nombre] = row.vista;
      if (row.inicial) inicial = row.nombre;
    }
    return { vistas, inicial };
  }

  // Transacción con lock por usuario: dos guardados simultáneos no superan el máximo ni se pisan
  async function enTransaccion(usuario, fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`circuito-compras-vistas|${normUsuario(usuario)}`]);
      const res = await fn(client);
      await client.query('COMMIT');
      return res;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    leer: usuario => leerCon(pool, usuario),

    guardar: (usuario, nombre, vista) => {
      const n = validarNombre(nombre);
      const v = validarVista(vista);
      const u = normUsuario(usuario);
      return enTransaccion(u, async db => {
        const r = await db.query(
          `SELECT count(*)::int AS total, bool_or(nombre = $2) AS existe FROM ${TABLA} WHERE usuario = $1`, [u, n]);
        if (!r.rows[0].existe && r.rows[0].total >= MAX_VISTAS) {
          throw new ErrorVista(`Podés guardar hasta ${MAX_VISTAS} vistas. Borrá alguna para guardar otra.`);
        }
        await db.query(
          `INSERT INTO ${TABLA} (usuario, nombre, vista) VALUES ($1, $2, $3::jsonb)
           ON CONFLICT (usuario, nombre) DO UPDATE SET vista = EXCLUDED.vista, actualizado = now()`,
          [u, n, JSON.stringify(v)]);
        return leerCon(db, u);
      });
    },

    borrar: (usuario, nombre) => {
      const u = normUsuario(usuario);
      return enTransaccion(u, async db => {
        const r = await db.query(`DELETE FROM ${TABLA} WHERE usuario = $1 AND nombre = $2`, [u, String(nombre)]);
        if (typeof nombre !== 'string' || r.rowCount === 0) throw new ErrorVista('La vista no existe');
        return leerCon(db, u);
      });
    },

    fijarInicial: (usuario, nombre) => {
      const u = normUsuario(usuario);
      return enTransaccion(u, async db => {
        if (nombre != null) {
          const r = await db.query(`SELECT 1 FROM ${TABLA} WHERE usuario = $1 AND nombre = $2`, [u, String(nombre)]);
          if (typeof nombre !== 'string' || r.rowCount === 0) throw new ErrorVista('La vista no existe');
        }
        // Dos pasos: el índice único parcial (una inicial por usuario) se chequea fila a fila
        await db.query(`UPDATE ${TABLA} SET inicial = false WHERE usuario = $1 AND inicial`, [u]);
        if (nombre != null) await db.query(`UPDATE ${TABLA} SET inicial = true WHERE usuario = $1 AND nombre = $2`, [u, nombre]);
        return leerCon(db, u);
      });
    },
  };
}

module.exports = { crearAlmacen, validarVista, validarNombre, ErrorVista, MAX_VISTAS };
