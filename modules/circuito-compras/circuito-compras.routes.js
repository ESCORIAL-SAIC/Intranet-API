const express = require("express");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
const { pool } = require("../../config/db");
const requireAuth = require("../../middleware/requireAuth");

const { resolverAlcance, puedeVer, describirAlcance, columnasPermitidas } = require("./lib/permisos");
const { transformar } = require("./lib/datos");
const { crearAlmacen, ErrorVista } = require("./lib/vistas");

const router = express.Router();

/* CIRCUITO DE COMPRAS — seguimiento SC → OC → recepción (CSC).
   Migrado del tablero independiente ngerez/Compras (reemplaza el Power BI de /circuito-compras).
   - SOLO LECTURA sobre el ERP: la consulta (sql/circuito_compras.sql, copia de
     public.v_circuito_compras + columnas de permisos) es pesada, así que corre en el servidor
     cada CIRCUITO_COMPRAS_CACHE_MINUTOS y todos los usuarios leen de esa copia en memoria.
     No hay actualización a demanda. El ciclo arranca con el primer pedido (no al levantar la API).
   - Cada usuario recibe solo las filas que puede ver según los permisos de la vista
     "Solicitudes de compra" del ERP (lib/permisos.js + lib/reglas-visibilidad.js), y las columnas
     de montos solo los grupos de compras. Las columnas internas (_xxx) nunca salen del servidor.
   - Lo único que escribe son las vistas guardadas de cada usuario (web.circuito_compras_vistas).
   Variables de entorno opcionales:
     CIRCUITO_COMPRAS_CACHE_MINUTOS  (default 10)
     CIRCUITO_COMPRAS_DEMO=1         datos y perfiles ficticios (solo desarrollo, no toca el ERP)
     CIRCUITO_COMPRAS_DEMO_USUARIO   con DEMO: perfil demo a usar (demo.jefecompras, demo.comprador,
                                     demo.compras, demo.comercial, demo.solicitante, demo.solger) */

const CACHE_MIN = Math.max(1, Number(process.env.CIRCUITO_COMPRAS_CACHE_MINUTOS) || 10);
const PERFIL_TTL_MS = 5 * 60 * 1000;   // cambios de gerencia/grupo en el ERP se ven en ≤ 5 min
const DEMO = process.env.CIRCUITO_COMPRAS_DEMO === "1" && process.env.NODE_ENV !== "production";

const demo = DEMO ? require("./lib/demo") : null;
const REGLAS = demo ? demo.reglasDemo(require("./lib/reglas-visibilidad")) : require("./lib/reglas-visibilidad");
const SQL_CIRCUITO = fs.readFileSync(path.join(__dirname, "sql", "circuito_compras.sql"), "utf8");
const vistas = crearAlmacen(pool);

// Consulta pesada: pool propio de UNA conexión con timeout largo, para no acaparar el pool
// compartido de la intranet. Las fechas llegan como texto (sin conversión a UTC):
// transformar() las normaliza a 'YYYY-MM-DD'.
const TIPOS_FECHA = new Set([1082, 1114, 1184]);
const poolPesado = new Pool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_DATABASE,
    max: 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    statement_timeout: 300000,
    query_timeout: 300000,
    application_name: "intranet-circuito-compras",
    types: { getTypeParser: (oid, format) => TIPOS_FECHA.has(oid) ? (s => s) : require("pg").types.getTypeParser(oid, format) },
});
poolPesado.on("error", err => console.error("[circuito-compras] error en cliente idle:", err.message));

// ── CACHÉ DEL CIRCUITO ──────────────────────────────────────
const cache = {
    datos: null,          // { columnas, filas, meta }
    actualizado: null,    // ISO de la última carga exitosa
    ultimoError: null,
    cargando: null,       // Promise mientras carga
    timer: null,
};

function refrescarCache() {
    if (cache.cargando) return cache.cargando;
    cache.cargando = (async () => {
        await null;   // si la carga fuera sincrónica (demo), el finally correría antes de asignar cache.cargando
        const t0 = Date.now();
        try {
            cache.datos = demo
                ? demo.generar()
                : transformar(await poolPesado.query({ text: SQL_CIRCUITO, rowMode: "array" }));
            cache.actualizado = new Date().toISOString();
            cache.ultimoError = null;
            console.log(`[circuito-compras] ${cache.datos.filas.length} filas en ${Date.now() - t0} ms`);
        } catch (err) {
            // Se conserva el caché anterior: mejor datos de hace un rato que nada
            cache.ultimoError = { cuando: new Date().toISOString(), mensaje: err.message };
            console.error("[circuito-compras] error al refrescar:", err.message);
        } finally {
            cache.cargando = null;
        }
    })();
    return cache.cargando;
}

function iniciarCiclo() {
    if (cache.timer) return;
    cache.timer = setInterval(refrescarCache, CACHE_MIN * 60 * 1000);
    cache.timer.unref();
}

// ── PERFIL DEL USUARIO (gerencia, grupos) ───────────────────
const perfiles = new Map();

async function obtenerPerfil(usuario) {
    const clave = String(usuario).trim().toLowerCase();
    const c = perfiles.get(clave);
    if (c && Date.now() - c.ts < PERFIL_TTL_MS) return c.perfil;

    let perfil;
    if (demo) {
        const u = demo.USUARIOS[String(process.env.CIRCUITO_COMPRAS_DEMO_USUARIO || clave).toLowerCase()];
        perfil = u ? { usuario: clave, ...u } : { usuario: clave, nombre: clave, gerenciaId: null, gerencia: null, grupos: [] };
    } else {
        const [r, g] = await Promise.all([
            pool.query(
                `SELECT ger.id AS gerencia_id, ger.nombre AS gerencia
                 FROM empleado emp
                 JOIN ud_empleado ud     ON ud.id  = emp.boextension_id
                 LEFT JOIN gerencia ger  ON ger.id = emp.gerencia_id
                 WHERE lower(trim(ud.usuario_sistema)) = $1
                   AND emp.activestatus = 0
                 LIMIT 1`, [clave]),
            pool.query(
                `SELECT DISTINCT gr.nombre
                 FROM v_grupousuario gr
                 JOIN itemgrupousuario igu ON igu.bo_place_id = gr.items_id AND igu.activo = true
                 JOIN usuario u            ON u.id = igu.usuario_id AND u.activestatus = 0
                 WHERE gr.activestatus = 0
                   AND lower(trim(u.nombre)) = $1`, [clave]),
        ]);
        const row = r.rows[0];
        perfil = {
            usuario: clave,
            gerenciaId: row ? row.gerencia_id : null,
            gerencia: row ? row.gerencia : null,
            grupos: g.rows.map(x => x.nombre),
        };
    }
    perfiles.set(clave, { perfil, ts: Date.now() });
    return perfil;
}

function fail(res, tag, err) {
    console.error(`[circuito-compras/${tag}]`, err && err.message ? err.message : err);
    return res.status(500).json({ error: "Error interno" });
}

function failVista(res, tag, err) {
    if (err instanceof ErrorVista) return res.status(400).json({ error: err.message });
    return fail(res, tag, err);
}

// GET /circuito-compras/estado — cuándo se actualizó el caché (el front recarga si cambió)
router.get("/circuito-compras/estado", requireAuth, (req, res) => {
    res.json({
        actualizado: cache.actualizado,
        errorActualizacion: cache.ultimoError ? cache.ultimoError.cuando : null,
    });
});

// GET /circuito-compras/datos — filas del circuito que el usuario puede ver
router.get("/circuito-compras/datos", requireAuth, async (req, res) => {
    try {
        const perfil = await obtenerPerfil(req.user.username);
        const alcance = resolverAlcance(perfil, REGLAS);
        if (alcance.soloGerencia && alcance.gerenciaId == null) {
            return res.status(403).json({
                sinAcceso: true,
                error: "Tu usuario solo puede ver las solicitudes de su gerencia, pero tu legajo en el ERP no tiene gerencia. Pedí a Sistemas que la cargue.",
            });
        }
        iniciarCiclo();
        if (!cache.datos) await refrescarCache();
        if (!cache.datos) return res.status(503).json({ error: "Los datos todavía no están disponibles. Probá en unos minutos." });

        const { columnas, filas, meta } = cache.datos;
        // Las columnas de montos se quitan acá, en el servidor (nunca llegan al navegador)
        const idx = columnasPermitidas(columnas, alcance);
        const todas = idx.length === columnas.length;
        const visibles = [];
        for (let i = 0; i < filas.length; i++) {
            if (puedeVer(meta[i], alcance)) visibles.push(todas ? filas[i] : idx.map(k => filas[i][k]));
        }
        res.json({
            actualizado: cache.actualizado,
            proximaActualizacion: cache.actualizado ? new Date(new Date(cache.actualizado).getTime() + CACHE_MIN * 60000).toISOString() : null,
            errorActualizacion: cache.ultimoError ? cache.ultimoError.cuando : null,
            alcance: { texto: describirAlcance(alcance) },
            columnas: todas ? columnas : idx.map(k => columnas[k]),
            filas: visibles,
        });
    } catch (err) {
        fail(res, "datos", err);
    }
});

// ── VISTAS GUARDADAS (por usuario) ──────────────────────────
router.get("/circuito-compras/vistas", requireAuth, async (req, res) => {
    try { res.json(await vistas.leer(req.user.username)); }
    catch (err) { failVista(res, "vistas/leer", err); }
});

router.put("/circuito-compras/vistas/:nombre", requireAuth, async (req, res) => {
    try { res.json(await vistas.guardar(req.user.username, req.params.nombre, req.body)); }
    catch (err) { failVista(res, "vistas/guardar", err); }
});

router.delete("/circuito-compras/vistas/:nombre", requireAuth, async (req, res) => {
    try { res.json(await vistas.borrar(req.user.username, req.params.nombre)); }
    catch (err) { failVista(res, "vistas/borrar", err); }
});

// Body: { nombre: "<vista>" } o { nombre: null } para quitar la inicial
router.put("/circuito-compras/vistas-inicial", requireAuth, async (req, res) => {
    try { res.json(await vistas.fijarInicial(req.user.username, (req.body || {}).nombre ?? null)); }
    catch (err) { failVista(res, "vistas/inicial", err); }
});

module.exports = router;
