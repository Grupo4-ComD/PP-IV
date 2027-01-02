import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface TurnoLimpiezaPdfItem {
  fecha_inicio?: string;
  fecha_fin?: string;
  rango_fechas: string;
  piso_depto: string;
  numero_uf: number;
  residente: string;
  estado: string;
}

function formatFechaAr(iso?: string): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/logo-icon.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Genera el PDF imprimible de 1 hoja del Cronograma de Limpieza (listo para pegar en el hall)
 * con el próximo ciclo de 9 semanas (o los turnos pasados).
 */
export async function exportarCronogramaLimpiezaPdf(
  turnos: TurnoLimpiezaPdfItem[],
  montoMulta: number = 30000
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const logoDataUrl = await loadLogoDataUrl();
  const hoyStr = new Date().toISOString().split("T")[0];

  // Seleccionar un ciclo completo de 9 semanas empezando desde la semana en curso (o la próxima disponible)
  const idxActual = turnos.findIndex(
    (t) =>
      t.estado === "en_curso" ||
      (t.fecha_inicio && t.fecha_fin && hoyStr >= t.fecha_inicio && hoyStr <= t.fecha_fin) ||
      (t.fecha_fin && t.fecha_fin >= hoyStr)
  );
  const ciclo = idxActual >= 0 ? turnos.slice(idxActual, idxActual + 9) : turnos.slice(0, 9);

  // Banda superior institucional
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 4.5, "F");

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "PNG", 14, 10, 14, 14);
    } catch {
      // Continuar sin logo si falla
    }
  }

  // Encabezado centrado
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text("CRONOGRAMA DE LIMPIEZA", 105, 17, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Consorcio de Propietarios Calle 425 • Rodriguez Peña 1454, Santos Lugares", 105, 23.5, {
    align: "center",
  });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(14, 28, 196, 28);

  // Tabla principal del ciclo (9 semanas, espacio amplio para completar fecha y firma en papel)
  const bodyRows = ciclo.map((t) => {
    const periodoTexto =
      t.fecha_inicio && t.fecha_fin
        ? `${formatFechaAr(t.fecha_inicio)} al ${formatFechaAr(t.fecha_fin)}`
        : t.rango_fechas;

    return [
      { content: periodoTexto, styles: { halign: "center" as const, fontSize: 9.5 } },
      {
        content: t.piso_depto,
        styles: { halign: "center" as const, fontStyle: "bold" as const, fontSize: 12, textColor: [15, 23, 42] as [number, number, number] },
      },
      { content: "", styles: { halign: "center" as const } },
      { content: "", styles: { halign: "left" as const } },
    ];
  });

  autoTable(doc, {
    startY: 33,
    margin: { left: 14, right: 14 },
    head: [["PERÍODO (LUNES A DOMINGO)", "UNIDAD\nRESPONSABLE", "FECHA", "FIRMA /\nOBSERVACIÓN"]],
    body: bodyRows,
    theme: "grid",
    styles: {
      minCellHeight: 13.5,
      valign: "middle",
      lineColor: [30, 41, 59],
      lineWidth: 0.35,
      textColor: [30, 41, 59],
      cellPadding: 2.5,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 8.5,
      halign: "center",
      valign: "middle",
      minCellHeight: 12,
      lineColor: [30, 41, 59],
      lineWidth: 0.4,
    },
    columnStyles: {
      0: { cellWidth: 56 },
      1: { cellWidth: 36 },
      2: { cellWidth: 34 },
      3: { cellWidth: 56 },
    },
  });

  const afterTableY = ((doc as any).lastAutoTable?.finalY || 175) + 8;

  // Bloque: TAREAS A REALIZAR Y RESPONSABILIDADES
  const box1H = 49;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, afterTableY, 182, box1H, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("TAREAS A REALIZAR Y RESPONSABILIDADES:", 20, afterTableY + 8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const tareas = [
    "•  Limpieza de pisos desde el 2° piso hasta la PB.",
    "•  Barrido de vereda y embolsado de residuos sueltos.",
    "•  Mantenimiento de vidrios y barandas de las escaleras.",
    "•  Se solicita a cada unidad mantener la limpieza durante su semana asignada.",
  ];
  tareas.forEach((linea, idx) => {
    doc.text(linea, 22, afterTableY + 15.5 + idx * 5.8);
  });

  // Nota destacada de multa
  doc.setFont("helvetica", "bolditalic");
  doc.setFontSize(9);
  doc.setTextColor(190, 18, 60);
  doc.text(
    `* Nota: El incumplimiento de la limpieza conlleva una multa de $${montoMulta.toLocaleString("es-AR")} cargada en la siguiente liquidación.`,
    20,
    afterTableY + 43.5
  );

  // Bloque: Recordatorio de convivencia
  const box2Y = afterTableY + box1H + 5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, box2Y, 182, 18, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Recordatorio de convivencia:", 20, box2Y + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.3);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Les agradecemos colaborar manteniendo la higiene y evitando la acumulación de residuos para preservar un ambiente agradable y libre de olores en los pasillos y espacios comunes. ¡Muchas gracias!",
    20,
    box2Y + 12,
    { maxWidth: 170 }
  );

  // Bloque: Invitación al Portal Web del Consorcio
  const portalUrl =
    typeof window !== "undefined" &&
    window.location?.origin &&
    !window.location.hostname.includes("localhost")
      ? window.location.origin
      : "";
  const box3Y = box2Y + 22;
  const box3H = portalUrl ? 15.5 : 11;
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(14, box3Y, 182, box3H, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(67, 56, 202);
  doc.text(
    "Portal Web del Consorcio: Para acceder, pida sus credenciales a la administración para controlar sus expensas y turnos desde la web.",
    105,
    box3Y + 6,
    { align: "center", maxWidth: 174 }
  );
  if (portalUrl) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(37, 99, 235);
    const linkW = doc.getTextWidth(portalUrl);
    const linkX = 105 - linkW / 2;
    doc.textWithLink(portalUrl, linkX, box3Y + 12, { url: portalUrl });
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(0.2);
    doc.line(linkX, box3Y + 12.8, linkX + linkW, box3Y + 12.8);
  }

  // Pie de página
  const fechaEmision = new Date().toLocaleDateString("es-AR");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Consorcio de Propietarios Calle 425 • Emitido el ${fechaEmision}`, 14, 286);
  doc.text("Página 1 de 1", 196, 286, { align: "right" });

  const inicioNombre = ciclo[0]?.fecha_inicio || hoyStr;
  doc.save(`Cronograma_Limpieza_Calle425_${inicioNombre}.pdf`);
}
