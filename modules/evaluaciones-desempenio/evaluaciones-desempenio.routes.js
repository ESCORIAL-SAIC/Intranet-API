const express = require("express");
const { pool } = require("../../config/db");
const requireAuth = require("../../middleware/requireAuth");
const { perteneceGrupo } = require("../../shared/grupos");

const router = express.Router();

// Preguntas que solo se muestran cuando el evaluado es mando medio o superior.
// Las preguntas se cargan en el ERP (itemsolicitud) y no tienen un campo para
// marcarlas, así que se restringen acá por id (pregunta_id de
// web.v_intranet_eval_desemp_pre_res).
const PREGUNTAS_SOLO_MANDOS = new Set([
    "20511ba5-70e4-4c1e-ace5-41d6c7e513db", // Pensamiento Estratégico - 2do Semestre 2026
]);

// Mando medio o superior según el nombre del puesto en el organigrama:
// Jefe, Gerente, Director/a, Presidente y Vice Presidente.
const REGEX_PUESTO_MANDO = /\b(jef[ea]|gerente|director[a]?|presidente)\b/i;

async function esMandoMedioOSuperior(username) {
    const result = await pool.query(`
        SELECT puesto.nombre AS puesto
        FROM ud_empleado ude
        LEFT JOIN ud_puestoorganigrama puesto ON ude.puestoorganigrama_id = puesto.id
        WHERE ude.usuario_sistema = $1
    `, [username]);
    return result.rows.some(r => r.puesto && REGEX_PUESTO_MANDO.test(r.puesto));
}

// Grupos habilitados a editar evaluaciones ya cargadas: Sistemas (administradores),
// gerente industrial y Dirección. Para sumar otro, agregarlo a la lista, ej. ",'rrhh'".
const GRUPOS_EDICION_EVALUACION = "'administradores','rol_gerente_industrial','Direccion'";

// Arma la estructura [{ id, pregunta, detalle, respuestas: [{ id, respuesta, detalle }] }]
// a partir de las filas de web.v_intranet_eval_desemp_pre_res (ordenadas por pregunta y nivel).
function armarPreguntas(rows) {
    const preguntas = [];
    const porId = new Map();
    rows.forEach(row => {
        let pregunta = porId.get(row.pregunta_id);
        if (!pregunta) {
            pregunta = {
                "id": row.pregunta_id,
                "pregunta": row.pregunta,
                "detalle": row.detalle,
                "respuestas": []
            };
            porId.set(row.pregunta_id, pregunta);
            preguntas.push(pregunta);
        }
        pregunta.respuestas.push({
            "id": row.respuesta_id,
            "respuesta": row.nivel,
            "detalle": row.respuesta
        });
    });
    return preguntas;
}

// Preguntas (con sus niveles) de un cuestionario para un evaluado puntual,
// aplicando el filtro de preguntas exclusivas de mandos medios.
async function obtenerPreguntasCuestionario(cuestionarioId, usuarioEvaluar) {
    const allDatas = await pool.query(
        "select qa.* from web.v_intranet_eval_desemp_pre_res qa where qa.cuestionario_id = $1 order by qa.pregunta_id, qa.nivel",
        [cuestionarioId]
    );
    let rows = allDatas.rows;
    if (rows.some(r => PREGUNTAS_SOLO_MANDOS.has(r.pregunta_id))) {
        const esMando = await esMandoMedioOSuperior(usuarioEvaluar);
        if (!esMando) {
            rows = rows.filter(r => !PREGUNTAS_SOLO_MANDOS.has(r.pregunta_id));
        }
    }
    return armarPreguntas(rows);
}

// Devuelve las preguntas que no tienen un nivel válido seleccionado.
function preguntasSinResponder(preguntas, respuestas) {
    const elegidas = new Map((respuestas || []).map(r => [String(r.preguntaId), String(r.respuestaId || "")]));
    return preguntas.filter(p => {
        const respuestaId = elegidas.get(String(p.id));
        return !respuestaId || !p.respuestas.some(r => String(r.id) === respuestaId);
    });
}

// Largo máximo de las observaciones por pregunta: se lee de la definición de la
// columna (si es varchar(N) devuelve N; si es text, null = sin límite). Se cachea.
let largoMaximoObservacionCache;
async function largoMaximoObservacion() {
    if (largoMaximoObservacionCache !== undefined) return largoMaximoObservacionCache;
    try {
        const r = await pool.query(`
            select character_maximum_length as largo
            from information_schema.columns
            where table_schema = 'web'
              and table_name = 'intranet_registro_respuestas_eval_desemp'
              and column_name = 'feedback'
        `);
        largoMaximoObservacionCache = r.rows[0] && r.rows[0].largo ? Number(r.rows[0].largo) : null;
    } catch (err) {
        console.log(err.message);
        return null;
    }
    return largoMaximoObservacionCache;
}

// Preguntas cuya observación supera el largo máximo de la columna.
function observacionesDemasiadoLargas(preguntas, respuestas, largoMaximo) {
    if (!largoMaximo) return [];
    const largas = new Set((respuestas || [])
        .filter(r => r.feedback && String(r.feedback).length > largoMaximo)
        .map(r => String(r.preguntaId)));
    return preguntas.filter(p => largas.has(String(p.id)));
}

function errorObservacionesLargas(largas, largoMaximo) {
    return {
        error: `Hay observaciones que superan el máximo de ${largoMaximo} caracteres`,
        largoMaximo,
        observacionesLargas: largas.map(p => ({ id: p.id, pregunta: p.pregunta }))
    };
}

// Registro de evaluación ya cargada + fecha fin del ciclo de su cuestionario.
async function obtenerRegistroEvaluacion(registroId) {
    const result = await pool.query(`
        select re.id, re.cuestionario_id, re.usuario, re.usuario_evaluar,
               c.fechahasta,
               coalesce(current_date <= c.fechahasta::date, false) as ciclo_abierto,
               fb.fecha_feedback
        from web.intranet_registro_eval_desemp re
        left join (
            select cuestionario_id, max(fechahasta) as fechahasta
            from web.v_intranet_eval_desemp_pre_res
            group by cuestionario_id
        ) c on c.cuestionario_id = re.cuestionario_id
        left join web.intranet_registro_eval_desemp_feedback fb on fb.registro_id = re.id
        where re.id = $1
    `, [registroId]);
    return result.rows[0] || null;
}

// Chequea si el usuario puede editar el registro: tiene que ser de Sistemas o gerente industrial
// y el ciclo de evaluación no tiene que haber terminado.
async function validarEdicion(registroId, username) {
    if (!registroId) {
        return { ok: false, status: 400, error: "Falta indicar la evaluación" };
    }
    const habilitado = await perteneceGrupo({ username, grupousuario: GRUPOS_EDICION_EVALUACION });
    if (!habilitado) {
        return { ok: false, status: 403, error: "No tenés permiso para editar evaluaciones de desempeño" };
    }
    const registro = await obtenerRegistroEvaluacion(registroId);
    if (!registro) {
        return { ok: false, status: 404, error: "La evaluación no existe" };
    }
    if (!registro.ciclo_abierto) {
        return { ok: false, status: 403, error: "El ciclo de evaluación ya finalizó, no se puede editar", registro };
    }
    return { ok: true, registro };
}

router.get("/evaluacion", requireAuth, async (req, res) => {
    try{
        const allDatas = await pool.query("select qa.cuestionario_id, qa.tipo, qa.fechadesde, qa.fechahasta from web.v_intranet_eval_desemp_pre_res qa where not exists (select 1 from web.intranet_registro_eval_desemp qb where qb.cuestionario_id = qa.cuestionario_id and qb.usuario = $1) group by 1,2,3,4", [req.user.username]);

        if(allDatas.rows.length > 0){
            return res.status(200).send({
                success: true,
                user: {
                    id: req.user.id,
                    username: req.user.username,
                }
            })
        }else{
            return res.status(400).send({
                success: false
            })
        }
    } catch (err) {
        console.log(err.message);
    }
})

/* EXAMEN DESEMPEÑO */


//Valida si el usuario tiene permisos para acceder a dicha evaluacion
router.get("/validar-eval", requireAuth, async(req, res) => {
    const result = []
    try {
        const allDatas = await pool.query(`(
            SELECT Z.cuestionario_id,Z.usuario_evaluar,Z.tipo,Z.fechadesde,Z.fechahasta FROM web.v_intranet_desemp_pend Z WHERE ((Z.USUARIO_SISTEMA = $1 AND NOT EXISTS (SELECT 1 FROM	web.intranet_registro_eval_desemp qb WHERE qb.usuario_evaluar = $1 and  qb.usuario = $1 and qb.cuestionario_id = $2) AND PERMITE_AUTOEVALUACION <> FALSE ) OR (Z.usuario_sistema1 = $1 AND not exists (select 1 from web.intranet_registro_eval_desemp qb where qb.cuestionario_id = Z.cuestionario_id and (((qb.usuario = $1 and qb.usuario_evaluar = Z.USUARIO_SISTEMA))))) ) AND Z.cuestionario_id = $2 and Z.usuario_evaluar = $3
            )`,[req.user.username, req.headers.cuestionario,req.headers.usuario])
            if(allDatas.rows.length > 0){
                return res.status(200).send({
                    success: true,
                    user: {
                        id: req.user.id,
                        username: req.user.username,
                    }
                })
            }else{
                return res.status(400).send({
                    success: false
                })
            }
    } catch (err) {
        console.log(err.message)
    }
})

//Obtiene un listado con las evaluacion pendientes a realizar del usuario
router.get("/evaluacion-desempenio-pend", requireAuth, async(req, res) => {
    try {
        const allDatas = await pool.query(`(
            SELECT DISTINCT Z.cuestionario_id, Z.empleado_evaluar,Z.usuario_evaluar,Z.tipo,Z.fechadesde,Z.fechahasta, $1 as evaluador FROM web.v_intranet_desemp_pend Z WHERE
            (
                Z.USUARIO_SISTEMA = $1 AND PERMITE_AUTOEVALUACION <> FALSE
                AND
                not exists (
                    select 1 from  web.intranet_registro_eval_desemp qa
                    where qa.cuestionario_id = Z.cuestionario_id
                    and (qa.usuario = $1 and qa.usuario_evaluar = $1)
                )
            )
            OR
            (
                Z.usuario_sistema1 = $1
                AND
                not exists (
                    select 1 from web.intranet_registro_eval_desemp qb
                    where qb.cuestionario_id = Z.cuestionario_id
                    and (qb.usuario = $1 and qb.usuario_evaluar = Z.USUARIO_SISTEMA)
                )
            )
            )`, [req.user.username])
        res.json(allDatas.rows)
    } catch (err) {
        console.log(err.message)
    }
})

//Muestra un listado con las preguntas y posibles respuestas de una evaluacion en especifico
router.get("/evaluacion-desempenio-det", requireAuth, async(req, res) => {
    const result = []
    try {
        const allDatas = await pool.query("select qa.* from web.v_intranet_eval_desemp_pre_res qa where not exists (select 1 from web.intranet_registro_eval_desemp qb where qb.cuestionario_id = qa.cuestionario_id and qb.usuario = $1 and qb.usuario_evaluar = $3) and qa.cuestionario_id = $2 order by qa.pregunta_id, qa.nivel", [req.user.username, req.headers.cuestionario, req.headers.usuario])
        let cuestionarioId = null
        let preguntas = []
        let autoEvaluacion = (req.user.username == req.headers.usuario)

        let rows = allDatas.rows
        if (rows.some(r => PREGUNTAS_SOLO_MANDOS.has(r.pregunta_id))) {
            const esMando = await esMandoMedioOSuperior(req.headers.usuario)
            if (!esMando) {
                rows = rows.filter(r => !PREGUNTAS_SOLO_MANDOS.has(r.pregunta_id))
            }
        }

        if (rows.length > 0) {
            cuestionarioId = rows[0].cuestionario_id
        }
        preguntas = armarPreguntas(rows)

        result.push({
            "id": cuestionarioId,
            "autoevaluacion": autoEvaluacion,
            "largoMaximoObservacion": await largoMaximoObservacion(),
            "preguntas": preguntas
        })

        res.json(result)
    } catch (err) {
        console.log(err.message)
    }
})

//Muestra un listado de las evaluacion de desempenio completadas por el usuario
router.get("/evaluacion-desempenio-completas", requireAuth, async(req, res) => {
    try {
        const allDatas = await pool.query("select * from web.v_intranet_eval_desemp_completas where usuario = $1", [req.user.username])
        res.json(allDatas.rows)
        //res.json(result)
    } catch (err) {
        console.log(err.message)
    }
})

router.get("/evaluacion-desempenio-completas-p", requireAuth, async(req, res) => {
    let result = {}
    let query = ""
    try {
        const e = {
            username: req.user.username,
            grupousuario: "'rol_jefe_rrhh'"
        }

        const val = await perteneceGrupo(e);

        if(val){
            query = "select * from web.v_intranet_eval_desemp_completas"
        }
        else{
            query = "select * from web.v_intranet_eval_desemp_completas where usuario = '"+ req.user.username +"'"
        }


        const sectores = []
        const tipos = []
        let registros = []

        const allDatas = await pool.query(query)

        allDatas.rows.forEach(row => {
            if(!sectores.some(e => e.id === row.sector_id)){
                sectores.push(
                    {
                        id: row.sector_id,
                        descripcion: row.sector
                    }
                )
            }
            if(!tipos.some(e => e.id === row.tipo_id)){
                tipos.push(
                    {
                        id: row.tipo_id,
                        descripcion: row.tipo
                    }
                )
            }

            //Oculto registros duplicados (muestro los que no son autoevaluaciones)
            if(registros.some(r => r.tipo_id === row.tipo_id && r.empleado_evaluar === row.empleado_evaluar)){
                if(row.usuario != row.usuario_evaluar){
                    registros = registros.filter(r => !(r.tipo_id === row.tipo_id && r.empleado_evaluar === row.empleado_evaluar && r.ususario === r.usuario_evaluar))
                    registros.push(row)
                }
            }else{
                registros.push(row)
            }
        })

        //Filtros

        if(req.headers.sector != "" && req.headers.sector != null){
            registros = registros.filter(r => r.sector_id == req.headers.sector)
        }

        if(req.headers.tipo != "" && req.headers.tipo != null){
            registros = registros.filter(r => r.tipo_id == req.headers.tipo)
        }

        if(req.headers.busqueda != "" && req.headers.busqueda != null){
            registros = registros.filter(r => r.empleado_evaluar.toLowerCase().includes(req.headers.busqueda.toLowerCase()))
        }


        // if(req.headers.empleado_id != "" && req.headers.empleado_id != null){
        //     registros = registros.filter(r => r.empleado_id == req.headers.empleado_id)
        // }

        result = {
            sectores: sectores,
            tipos: tipos,
            registros: registros
        }
        res.json(result)
    } catch (err) {
        console.log(err.message)
    }
})

//Muestra un listado de las evaluacion de desempenio completadas por el usuario
router.get("/evaluacion-desempenio-completas-full", requireAuth, async(req, res) => {
    try {
        const allDatas = await pool.query("select * from web.v_intranet_eval_desemp_completas")
        res.json(allDatas.rows)
    } catch (err) {
        console.log(err.message)
    }
})

//Muestra en detalle las respuestas completadas en una evaluacion en especifico
router.get("/evaluacion-desempenio-completas-res", requireAuth, async(req, res) => {
    const result = []
    try {
        let preguntas = []
        let respuestas = []
        let pregunta = ''
        let superior = false
        let cuestionarioId = ''
        let empleadoEvaluar = ''
        let usuarioEvaluar = ''
        let tipo = ''
        let fecha = ''
        let feedback = ''
        let fechaFeedback = ''
        let autoEvaluacion = false
        const allDatas = await pool.query(`
        select *, UPPER(substring(z.usuario,1,2)) as inicial_usuario
        from web.v_intranet_eval_desemp_completas_respuestas z
        where (z.id = $1)
        or
        (z.usuario = (
        select usuario_evaluar from web.intranet_registro_eval_desemp re where re.id = $1 and re.cuestionario_id = z.cuestionario_id
        ) and z.usuario = z.usuario_evaluar)
        group by 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16
        order by z.pregunta, z.superior desc
        `, [req.headers.cuestionario])
        allDatas.rows.forEach(row => {
            if(row == allDatas.rows[0]){
                cuestionarioId = row.cuestionario_id
                empleadoEvaluar = row.empleado_evaluar
                usuarioEvaluar = row.usuario_evaluar
                pregunta = row.pregunta
                fecha = row.fecha
                tipo = row.encuesta
                feedback = row.feedback
                fechaFeedback = row.fecha_feedback
                autoEvaluacion = (req.user.username == row.usuario_evaluar)
            }
            if (pregunta == row.pregunta){
                respuestas.push({
                    "fecha":row.fecha,
                    "superior":row.superior,
                    "usuario":row.usuario,
                    "empleado": row.empleado,
                    "respuesta": row.respuesta,
                    "puntuacion": row.puntuacion,
                    "feedback": row.resfeedback,
                    "inicial": row.inicial_usuario
                })
            }else{
                preguntas.push({
                    "pregunta": pregunta,
                    "respuestas": respuestas
                })
                respuestas = []
                respuestas.push({
                    "fecha":row.fecha,
                    "superior":superior,
                    "usuario":row.usuario,
                    "empleado": row.empleado,
                    "respuesta": row.respuesta,
                    "puntuacion": row.puntuacion,
                    "feedback": row.resfeedback,
                    "inicial": row.inicial_usuario
                })
            }
        pregunta = row.pregunta
        })

        preguntas.push({
            "pregunta": pregunta,
            "respuestas": respuestas
        })

        result.push({
            "id": cuestionarioId,
            "fecha": fecha,
            "tipo": tipo,
            "usuario_evaluar": usuarioEvaluar,
            "empleado_evaluar": empleadoEvaluar,
            "feedback": feedback,
            "fechaFeedback": fechaFeedback,
            "autoEvaluacion": autoEvaluacion,
            "preguntas": preguntas
        })

        res.json(result)
    } catch (err) {
        console.log(err.message)
    }
})

//Recibe un json con las respuestas completas y las registra en una tabla con sus preguntas especificas
router.post("/enviar-evaluacion", requireAuth, async(req, res) => {
    const cuestionarioId = req.headers.cuestionario
    const usuarioEvaluar = req.headers.usuario
    const autoEvaluacion = req.user.username == usuarioEvaluar
    const respuestas = Array.isArray(req.body.respuestas) ? req.body.respuestas : []

    let client
    try {
        // Validación: todas las preguntas tienen que tener un nivel cargado
        const preguntas = await obtenerPreguntasCuestionario(cuestionarioId, usuarioEvaluar)
        const faltantes = preguntasSinResponder(preguntas, respuestas)
        if (preguntas.length === 0 || faltantes.length > 0) {
            return res.status(400).json({
                error: "Faltan cargar niveles en algunas preguntas",
                faltantes: faltantes.map(p => ({ id: p.id, pregunta: p.pregunta }))
            })
        }
        if (!autoEvaluacion && !req.body.feedbackFecha) {
            return res.status(400).json({ error: "Falta definir la fecha de la reunión de feedback", faltaFechaFeedback: true })
        }
        const largoMaximo = await largoMaximoObservacion()
        const largas = observacionesDemasiadoLargas(preguntas, respuestas, largoMaximo)
        if (largas.length > 0) {
            return res.status(400).json(errorObservacionesLargas(largas, largoMaximo))
        }

        client = await pool.connect()
        await client.query("BEGIN")
        const registro = await client.query("insert into web.intranet_registro_eval_desemp (cuestionario_id, usuario, usuario_evaluar) values($1, $2, $3) returning id",[cuestionarioId, req.user.username, usuarioEvaluar])
        const registroId = registro.rows[0].id

        if(!autoEvaluacion){
            await client.query("insert into web.intranet_registro_eval_desemp_feedback (registro_id, fecha_feedback) values($1, $2 ::timestamptz)",[registroId, req.body.feedbackFecha])
        }
        for (const ele of respuestas) {
            await client.query("insert into web.intranet_registro_respuestas_eval_desemp (registro_id, pregunta_id, respuesta_id, feedback) values($1, $2, $3, $4)", [registroId, ele.preguntaId, ele.respuestaId, ele.feedback])
        }
        await client.query("COMMIT")
        res.status(200).json({ success: true, id: registroId })
    } catch (err) {
        if (client) await client.query("ROLLBACK").catch(() => {})
        console.log(err);
        if (err.code === "22001") {
            // value too long: algún texto supera el largo de su columna
            return res.status(400).json({ error: "Alguna observación es demasiado larga, acortala e intentá nuevamente" })
        }
        res.status(500).json({ error: "No se pudo guardar la evaluación" })
    } finally {
        if (client) client.release()
    }
})

// Indica si el usuario logueado puede editar una evaluación ya cargada
// (Sistemas/gerente industrial y ciclo de evaluación vigente). Header Registro: id del registro.
router.get("/evaluacion-desempenio-permisos", requireAuth, async(req, res) => {
    try {
        const validacion = await validarEdicion(req.headers.registro, req.user.username)
        res.json({
            puedeEditar: validacion.ok,
            motivo: validacion.ok ? null : validacion.error,
            fechaFin: validacion.registro ? validacion.registro.fechahasta : null
        })
    } catch (err) {
        console.log(err.message)
        res.json({ puedeEditar: false, motivo: "No se pudo validar el permiso de edición" })
    }
})

// Datos para editar una evaluación ya cargada: preguntas con niveles + respuestas actuales.
router.get("/evaluacion-desempenio-edicion", requireAuth, async(req, res) => {
    try {
        const validacion = await validarEdicion(req.headers.registro, req.user.username)
        if (!validacion.ok) {
            return res.status(validacion.status).json({ error: validacion.error })
        }
        const registro = validacion.registro
        const preguntas = await obtenerPreguntasCuestionario(registro.cuestionario_id, registro.usuario_evaluar)
        const respuestas = await pool.query(
            "select pregunta_id, respuesta_id, feedback from web.intranet_registro_respuestas_eval_desemp where registro_id = $1",
            [registro.id]
        )
        res.json({
            registro: {
                id: registro.id,
                cuestionario_id: registro.cuestionario_id,
                usuario: registro.usuario,
                usuario_evaluar: registro.usuario_evaluar,
                autoevaluacion: registro.usuario == registro.usuario_evaluar,
                fechaFin: registro.fechahasta,
                fechaFeedback: registro.fecha_feedback
            },
            preguntas,
            respuestas: respuestas.rows,
            largoMaximoObservacion: await largoMaximoObservacion()
        })
    } catch (err) {
        console.log(err.message)
        res.status(500).json({ error: "No se pudo obtener la evaluación" })
    }
})

// Reemplaza las respuestas de una evaluación ya cargada (Sistemas o gerente industrial, hasta la fecha fin del ciclo).
router.put("/editar-evaluacion", requireAuth, async(req, res) => {
    const respuestas = Array.isArray(req.body.respuestas) ? req.body.respuestas : []
    let client
    try {
        const validacion = await validarEdicion(req.headers.registro, req.user.username)
        if (!validacion.ok) {
            return res.status(validacion.status).json({ error: validacion.error })
        }
        const registro = validacion.registro
        const autoEvaluacion = registro.usuario == registro.usuario_evaluar

        const preguntas = await obtenerPreguntasCuestionario(registro.cuestionario_id, registro.usuario_evaluar)
        const faltantes = preguntasSinResponder(preguntas, respuestas)
        if (preguntas.length === 0 || faltantes.length > 0) {
            return res.status(400).json({
                error: "Faltan cargar niveles en algunas preguntas",
                faltantes: faltantes.map(p => ({ id: p.id, pregunta: p.pregunta }))
            })
        }
        if (!autoEvaluacion && !req.body.feedbackFecha) {
            return res.status(400).json({ error: "Falta definir la fecha de la reunión de feedback", faltaFechaFeedback: true })
        }
        const largoMaximo = await largoMaximoObservacion()
        const largas = observacionesDemasiadoLargas(preguntas, respuestas, largoMaximo)
        if (largas.length > 0) {
            return res.status(400).json(errorObservacionesLargas(largas, largoMaximo))
        }

        client = await pool.connect()
        await client.query("BEGIN")
        await client.query("delete from web.intranet_registro_respuestas_eval_desemp where registro_id = $1", [registro.id])
        for (const ele of respuestas) {
            await client.query("insert into web.intranet_registro_respuestas_eval_desemp (registro_id, pregunta_id, respuesta_id, feedback) values($1, $2, $3, $4)", [registro.id, ele.preguntaId, ele.respuestaId, ele.feedback])
        }
        if (!autoEvaluacion) {
            const upd = await client.query("update web.intranet_registro_eval_desemp_feedback set fecha_feedback = $2 ::timestamptz where registro_id = $1", [registro.id, req.body.feedbackFecha])
            if (upd.rowCount === 0) {
                await client.query("insert into web.intranet_registro_eval_desemp_feedback (registro_id, fecha_feedback) values($1, $2 ::timestamptz)", [registro.id, req.body.feedbackFecha])
            }
        }
        await client.query("COMMIT")
        console.log(`[evaluaciones-desempenio] registro ${registro.id} editado por ${req.user.username}`)
        res.json({ success: true, id: registro.id })
    } catch (err) {
        if (client) await client.query("ROLLBACK").catch(() => {})
        console.log(err);
        if (err.code === "22001") {
            // value too long: algún texto supera el largo de su columna
            return res.status(400).json({ error: "Alguna observación es demasiado larga, acortala e intentá nuevamente" })
        }
        res.status(500).json({ error: "No se pudo guardar la edición de la evaluación" })
    } finally {
        if (client) client.release()
    }
})

router.post("/agregar-puntos-feedback", requireAuth, async(req, res) => {
    try{
        await pool.query("update web.intranet_registro_eval_desemp_feedback set feedback = $2 where registro_id = $1",[req.headers.cuestionario, req.body.feedback])
    } catch (err) {
        console.log(err);
    }

    res.sendStatus(200)
})

module.exports = router;
