-- ============================================================
--  Circuito de compras — consulta que usa el tablero
--
--  Es public.v_circuito_compras COPIADA, más columnas internas para
--  permisos (las que empiezan con "_" nunca se envían al navegador;
--  ver lib/permisos.js):
--    _solicitante_usuario  usuario del ERP del solicitante (ud_empleado.usuario_sistema)
--    _creador_usuario      usuario que cargó la SC (trrequerimiento.usuario)
--    _sol_gerencia_id      gerencia del legajo del solicitante
--    _sol_gerencia_nombre  nombre de esa gerencia
--    _gerencia_sc_id       gerencia de la SC (udsolcab.gerenciasc_id)
--    _departamento_codigo  departamento del solicitante (confidencial RRHH = D23)
--  y una visible: "DEPTO SOLICITANTE".
--
--  Si se modifica la vista en el ERP, replicar el cambio acá.
-- ============================================================
 SELECT solicitud_item.numerodocumento AS "SC",
    "substring"(solicitud_item.fechadocumento::text, 1, 8)::date AS "FECHA SC",
    "substring"(scliberada.scliberada, 1, 8)::date AS "FECHA LIB SC",
    solicitud_cab.nombreoriginante AS "COMPRADOR SC",
    solicitud_flag.descripcion AS "ESTADO SC",
    solicitud_cab.detalle AS "DESCRIPCION SC",
        CASE
            WHEN udsolcab.urgente = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "URGENTE",
    udsolcab.tipourgencia_n AS "CRITICIDAD",
    udsolcab.justificacioncriticidad AS "JUSTIFICACION_CRITICIDAD",
    solicitud_item.nombrereferencia AS "CODIGO SC",
    solicitud_item.descripcion AS "DESCRIPCION CODIGO",
    round(solicitud_item.cantidad2_cantidad, 2) AS "CANTIDAD SC",
        CASE
            WHEN itroc.cancelado = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "SALDADO SC",
    udsolcab.solicitante_n AS "SOLICITANTE",
    dep_sol.nombre AS "DEPTO SOLICITANTE",
    udsolcab.gerenciasc_n AS "GERENCIA SOLICITANTE",
    solicitud_item.fechaentrega AS "FECHA NECESIDAD",
    proyecto.codigo AS codigoproyecto,
    proyecto.descripcion AS descripproyecto,
    itemoc.numerodocumento AS "OC",
    "substring"(ordencompra.fechaactual::text, 1, 8)::date AS "FECHA OC",
    "substring"(oclib.oclib, 1, 8)::date AS "FECHA LIB OC",
    flagoc.descripcion AS "ESTADO OC",
        CASE
            WHEN udoc.digitalizada = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "DIGITALIZADA",
    ordencompra.usuario AS "COMPRADOR",
    ordencompra.nombredestinatario AS "PROVEEDOR",
    udoc.swift AS "SWIFT PAGADO",
    udoc.sepaimpo AS "SEPAIMPO",
    ordencompra.nombremoneda AS "MONEDA",
    ordencompra.cotizacion AS "COTIZACION",
    round(itemoc.cantidad2_cantidad, 2) AS "CANTIDAD OC",
        CASE
            WHEN itrcsc.cancelado = true OR itrcsc.cancelado IS NULL THEN 'SI'::text
            ELSE 'NO'::text
        END AS "SALDADO OC",
    round(itroc.cantpend2_cantidad, 2) AS "CANT OC VS SC",
    itemoc.preciounitariofinal AS "PRECIO UNITARIO",
    itemoc.importebonificado AS "MONTO BONIFICACION",
    itemoc.total2_importe AS "PRECIO TOTAL",
    "substring"(itemoc.fechaentrega::text, 1, 8)::date AS "FECHA ENTREGA",
    tp.observacion AS "CONDICION PAGO",
    udoc.clasificacion_n AS "CLASIFICACION DE OC",
    "substring"(plcompras.plcompras, 1, 8)::date AS "FECHA LIB OC-COMPRAS",
    "substring"(plger.plger, 1, 8)::date AS "FECHA LIB OC-GERENCIA",
    "substring"(pldir.pldir, 1, 8)::date AS "FECHA LIB OC-DIRECCION",
    "substring"(itemcsc.momentotr::text, 1, 8)::date AS "FECHA RECEPCION",
    constancia.numerodocumento AS "CSC",
    "substring"(constancia.fechaactual::text, 1, 8)::date AS "FECHA CSC",
    "substring"(csccum.csccum, 1, 8)::date AS "FECHA CSC CUMPLIDA",
    flagcsc.descripcion AS "ESTADO CSC",
    round(itemcsc.cantidad2_cantidad, 2) AS "CANTIDAD CSC",
    round(itrcsc.cantpend2_cantidad, 2) AS "CANT OC VS CSC",
    cc.nombre AS "CENTRO COSTOS",
    ud_sol.usuario_sistema AS "_solicitante_usuario",
    solicitud_cab.usuario AS "_creador_usuario",
    emp_sol.gerencia_id AS "_sol_gerencia_id",
    ger_sol.nombre AS "_sol_gerencia_nombre",
    udsolcab.gerenciasc_id AS "_gerencia_sc_id",
    dep_sol.codigo AS "_departamento_codigo"
   FROM itemrequerimiento solicitud_item
     LEFT JOIN trrequerimiento solicitud_cab ON solicitud_cab.id = solicitud_item.placeowner_id
     LEFT JOIN flag solicitud_flag ON solicitud_cab.flag_id = solicitud_flag.id
     LEFT JOIN ud_solicitud_compra_enc udsolcab ON udsolcab.id = solicitud_cab.boextension_id
     LEFT JOIN empleado emp_sol ON emp_sol.id = udsolcab.solicitante_id
     LEFT JOIN departamento dep_sol ON dep_sol.id = emp_sol.departamento_id
     LEFT JOIN ud_empleado ud_sol ON ud_sol.id = emp_sol.boextension_id
     LEFT JOIN gerencia ger_sol ON ger_sol.id = emp_sol.gerencia_id
     LEFT JOIN ud_solicitudcompra uditem ON uditem.id = solicitud_item.boextension_id
     LEFT JOIN ud_proyecto proyecto ON proyecto.id = uditem.proyecto_id
     LEFT JOIN v_centrocostos cc ON cc.id = solicitud_item.centrocostos_id
     LEFT JOIN itemtr itroc ON itroc.itemtransaccion_id = solicitud_item.id AND itroc.cantori2_cantidad > 0::numeric
     LEFT JOIN itemordencompra itemoc ON itemoc.itempendiente_id = itroc.id AND itemoc.tipotransaccion_id = '0e722e76-1b08-4df3-854c-c719c6940f35'::uuid
     LEFT JOIN trordencompra ordencompra ON ordencompra.id = itemoc.placeowner_id
     LEFT JOIN v_ud_trordendecompra udoc ON ordencompra.boextension_id = udoc.id
     LEFT JOIN flag flagoc ON ordencompra.flag_id = flagoc.id
     LEFT JOIN tipopago tp ON tp.id = ordencompra.tipopago_id
     LEFT JOIN ud_tipopago udtp ON udtp.id = tp.boextension_id
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS scliberada
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.atributo::text ~~* '%Transición%'::text AND alias_0.valoractual::text ~~* '%Liberada%'::text AND alias_0.objeto_id = solicitud_cab.id
         LIMIT 1) scliberada ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS plcompras
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.atributo::text ~~* '%Transición%'::text AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Compras%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) plcompras ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS pldir
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Direccion%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) pldir ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS plger
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Gerencia%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) plger ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS oclib
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* 'Liberada%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) oclib ON true
     LEFT JOIN itemtr itrcsc ON itrcsc.itemtransaccion_id = itemoc.id AND itrcsc.cantori2_cantidad > 0::numeric AND itrcsc.relaciontrorig_id = '2ae17ed8-2af8-4584-8886-1e4d34f052bd'::uuid
     LEFT JOIN itemordencompra itemcsc ON itemcsc.itempendiente_id = itrcsc.id AND itemcsc.tipotransaccion_id = 'e5887da3-618d-11d5-931e-00e07d9040b9'::uuid AND itemcsc.cantidad2_cantidad > 0::numeric
     LEFT JOIN trordencompra constancia ON constancia.id = itemcsc.placeowner_id
     LEFT JOIN flag flagcsc ON constancia.flag_id = flagcsc.id
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS csccum
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* 'Cumplida%'::text AND alias_0.objeto_id = constancia.id
         LIMIT 1) csccum ON true
  WHERE 0 = 0 AND (flagcsc.descripcion::text !~~* '%anul%'::text OR flagcsc.* IS NULL) AND (flagoc.descripcion::text !~~* '%anul%'::text OR flagoc.* IS NULL) AND solicitud_cab.estado::text <> 'N'::text AND (itemoc.estadotr::text <> 'N'::text OR itemoc.estadotr IS NULL) AND "substring"(solicitud_item.fechadocumento::text, 1, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND solicitud_cab.tipotransaccion_id = '590a78dc-6126-4528-b58f-7e2c08338933'::uuid AND ordencompra.vinculotr_id IS NULL
UNION ALL
 SELECT solicitud_item.numerodocumento AS "SC",
    "substring"(solicitud_item.fechadocumento::text, 1, 8)::date AS "FECHA SC",
    "substring"(scliberada.scliberada, 1, 8)::date AS "FECHA LIB SC",
    solicitud_cab.nombreoriginante AS "COMPRADOR SC",
    solicitud_flag.descripcion AS "ESTADO SC",
    solicitud_cab.detalle AS "DESCRIPCION SC",
        CASE
            WHEN udsolcab.urgente = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "URGENTE",
    udsolcab.tipourgencia_n AS "CRITICIDAD",
    udsolcab.justificacioncriticidad AS "JUSTIFICACION_CRITICIDAD",
    solicitud_item.nombrereferencia AS "CODIGO SC",
    solicitud_item.descripcion AS "DESCRIPCION CODIGO",
    round(solicitud_item.cantidad2_cantidad, 2) AS "CANTIDAD SC",
        CASE
            WHEN itroc.cancelado = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "SALDADO SC",
    udsolcab.solicitante_n AS "SOLICITANTE",
    dep_sol.nombre AS "DEPTO SOLICITANTE",
    udsolcab.gerenciasc_n AS "GERENCIA SOLICITANTE",
    solicitud_item.fechaentrega AS "FECHA NECESIDAD",
    proyecto.codigo AS codigoproyecto,
    proyecto.descripcion AS descripproyecto,
    itemoc.numerodocumento AS "OC",
    "substring"(ordencompra.fechaactual::text, 1, 8)::date AS "FECHA OC",
    "substring"(oclib.oclib, 1, 8)::date AS "FECHA LIB OC",
    flagoc.descripcion AS "ESTADO OC",
        CASE
            WHEN udoc.digitalizada = true THEN 'SI'::text
            ELSE 'NO'::text
        END AS "DIGITALIZADA",
    ordencompra.usuario AS "COMPRADOR",
    ordencompra.nombredestinatario AS "PROVEEDOR",
    udoc.swift AS "SWIFT PAGADO",
    udoc.sepaimpo AS "SEPAIMPO",
    ordencompra.nombremoneda AS "MONEDA",
    ordencompra.cotizacion AS "COTIZACION",
    round(itemoc.cantidad2_cantidad, 2) AS "CANTIDAD OC",
        CASE
            WHEN itrcsc.cancelado = true OR itrcsc.cancelado IS NULL THEN 'SI'::text
            ELSE 'NO'::text
        END AS "SALDADO OC",
    round(itroc.cantpend2_cantidad, 2) AS "CANT OC VS SC",
    itemoc.preciounitariofinal AS "PRECIO UNITARIO",
    itemoc.importebonificado AS "MONTO BONIFICACION",
    itemoc.total2_importe AS "PRECIO TOTAL",
    "substring"(ordencompra.fechaentrega::text, 1, 8)::date AS "FECHA ENTREGA",
    tp.observacion AS "CONDICION PAGO",
    udoc.clasificacion_n AS "CLASIFICACION DE OC",
    "substring"(plcompras.plcompras, 1, 8)::date AS "FECHA LIB OC-COMPRAS",
    "substring"(plger.plger, 1, 8)::date AS "FECHA LIB OC-GERENCIA",
    "substring"(pldir.pldir, 1, 8)::date AS "FECHA LIB OC-DIRECCION",
    "substring"(itemcsc.momentotr::text, 1, 8)::date AS "FECHA RECEPCION",
    constancia.numerodocumento AS "CSC",
    "substring"(constancia.fechaactual::text, 1, 8)::date AS "FECHA CSC",
    "substring"(csccum.csccum, 1, 8)::date AS "FECHA CSC CUMPLIDA",
    flagcsc.descripcion AS "ESTADO CSC",
    round(itemcsc.cantidad2_cantidad, 2) AS "CANTIDAD CSC",
    round(itrcsc.cantpend2_cantidad, 2) AS "CANT OC VS CSC",
    cc.nombre AS "CENTRO COSTOS",
    ud_sol.usuario_sistema AS "_solicitante_usuario",
    solicitud_cab.usuario AS "_creador_usuario",
    emp_sol.gerencia_id AS "_sol_gerencia_id",
    ger_sol.nombre AS "_sol_gerencia_nombre",
    udsolcab.gerenciasc_id AS "_gerencia_sc_id",
    dep_sol.codigo AS "_departamento_codigo"
   FROM trordencompra ordencompra
     LEFT JOIN ( SELECT row_number() OVER (PARTITION BY itemoc_1.placeowner_id ORDER BY itemoc_1.numeroitem) AS rn,
            itemoc_1.id,
            itemoc_1.placeowner_id,
            itemoc_1.tipotransaccion_id,
            itemoc_1.numerodocumento,
            itemoc_1.cantidad2_cantidad,
            itemoc_1.preciounitariofinal,
            itemoc_1.importebonificado,
            itemoc_1.total2_importe,
            itemoc_1.estadotr,
            itemoc_1.centrocostos_id
           FROM itemordencompra itemoc_1) itemoc ON itemoc.placeowner_id = ordencompra.id AND itemoc.tipotransaccion_id = '0e722e76-1b08-4df3-854c-c719c6940f35'::uuid
     LEFT JOIN ( SELECT itemoc_1.itempendiente_id,
            itemoc_1.rn,
            trordencompra.id AS oc_id
           FROM trordencompra
             LEFT JOIN ( SELECT row_number() OVER (PARTITION BY itemoc_2.placeowner_id ORDER BY itemoc_2.numeroitem) AS rn,
                    itemoc_2.placeowner_id,
                    itemoc_2.tipotransaccion_id,
                    itemoc_2.itempendiente_id
                   FROM itemordencompra itemoc_2) itemoc_1 ON itemoc_1.placeowner_id = trordencompra.id
          WHERE itemoc_1.tipotransaccion_id = '0e722e76-1b08-4df3-854c-c719c6940f35'::uuid) recotizada ON ordencompra.vinculotr_id = recotizada.oc_id AND itemoc.rn = recotizada.rn
     LEFT JOIN itemtr itroc ON recotizada.itempendiente_id = itroc.id AND itroc.cantori2_cantidad > 0::numeric
     LEFT JOIN itemrequerimiento solicitud_item ON itroc.itemtransaccion_id = solicitud_item.id
     LEFT JOIN trrequerimiento solicitud_cab ON solicitud_cab.id = solicitud_item.placeowner_id
     LEFT JOIN flag solicitud_flag ON solicitud_cab.flag_id = solicitud_flag.id
     LEFT JOIN ud_solicitud_compra_enc udsolcab ON udsolcab.id = solicitud_cab.boextension_id
     LEFT JOIN empleado emp_sol ON emp_sol.id = udsolcab.solicitante_id
     LEFT JOIN departamento dep_sol ON dep_sol.id = emp_sol.departamento_id
     LEFT JOIN ud_empleado ud_sol ON ud_sol.id = emp_sol.boextension_id
     LEFT JOIN gerencia ger_sol ON ger_sol.id = emp_sol.gerencia_id
     LEFT JOIN ud_solicitudcompra uditem ON uditem.id = solicitud_item.boextension_id
     LEFT JOIN ud_proyecto proyecto ON proyecto.id = uditem.proyecto_id
     LEFT JOIN v_ud_trordendecompra udoc ON ordencompra.boextension_id = udoc.id
     LEFT JOIN v_centrocostos cc ON cc.id = itemoc.centrocostos_id
     LEFT JOIN flag flagoc ON ordencompra.flag_id = flagoc.id
     LEFT JOIN tipopago tp ON tp.id = ordencompra.tipopago_id
     LEFT JOIN ud_tipopago udtp ON udtp.id = tp.boextension_id
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS scliberada
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.atributo::text ~~* '%Transición%'::text AND alias_0.valoractual::text ~~* '%Liberada%'::text AND alias_0.objeto_id = solicitud_cab.id
         LIMIT 1) scliberada ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS plcompras
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.atributo::text ~~* '%Transición%'::text AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Compras%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) plcompras ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS pldir
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Direccion%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) pldir ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS plger
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* '%Pendiente Liberacion Gerencia%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) plger ON true
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS oclib
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* 'Liberada%'::text AND alias_0.objeto_id = ordencompra.id
         LIMIT 1) oclib ON true
     LEFT JOIN itemtr itrcsc ON itrcsc.itemtransaccion_id = itemoc.id AND itrcsc.cantori2_cantidad > 0::numeric AND itrcsc.relaciontrorig_id = '2ae17ed8-2af8-4584-8886-1e4d34f052bd'::uuid
     LEFT JOIN itemordencompra itemcsc ON itemcsc.itempendiente_id = itrcsc.id AND itemcsc.tipotransaccion_id = 'e5887da3-618d-11d5-931e-00e07d9040b9'::uuid AND itemcsc.cantidad2_cantidad > 0::numeric
     LEFT JOIN trordencompra constancia ON constancia.id = itemcsc.placeowner_id
     LEFT JOIN flag flagcsc ON constancia.flag_id = flagcsc.id
     LEFT JOIN LATERAL ( SELECT max(alias_0.fecha::text) AS csccum
           FROM v_auditoria alias_0
          WHERE "left"(alias_0.fecha::text, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND alias_0.valoractual::text ~~* 'Cumplida%'::text AND alias_0.objeto_id = constancia.id
         LIMIT 1) csccum ON true
  WHERE (flagcsc.descripcion::text !~~* '%anul%'::text OR flagcsc.* IS NULL) AND (flagoc.descripcion::text !~~* '%anul%'::text OR flagoc.* IS NULL) AND solicitud_cab.estado::text <> 'N'::text AND (itemoc.estadotr::text <> 'N'::text OR itemoc.estadotr IS NULL) AND "substring"(solicitud_item.fechadocumento::text, 1, 8) >= to_char(CURRENT_DATE - '1 year'::interval, 'YYYYMMDD'::text) AND solicitud_cab.tipotransaccion_id = '590a78dc-6126-4528-b58f-7e2c08338933'::uuid AND ordencompra.vinculotr_id IS NOT NULL
