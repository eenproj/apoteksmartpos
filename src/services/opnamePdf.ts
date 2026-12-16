import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import {formatDateID, formatNumberID, formatRupiah, sanitizeImageSrc} from './security';
import type {ApotekProfile, StockOpnameRecord} from '../types/apotek';

export interface OpnamePdfExportInput {
  title: string;
  noOpname?: string;
  tanggal: string;
  petugas?: string;
  apotek?: ApotekProfile | null;
  rows: StockOpnameRecord[];
  onlyDiscrepancies?: boolean;
  blindMode?: boolean;
}

function cleanPdfFileName(base: string): string {
  const safe = base
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${safe || 'laporan_opname_stok'}.pdf`;
}

export function buildOpnamePdfBlob(input: OpnamePdfExportInput): {
  blob: Blob;
  filename: string;
  summaryText: string;
} {
  const sourceRows = input.onlyDiscrepancies
    ? input.rows.filter((r) => Number(r.Penyesuaian || 0) !== 0)
    : input.rows;

  let matchCount = 0;
  let surplusCount = 0;
  let shortageCount = 0;
  let surplusQty = 0;
  let shortageQty = 0;
  let sysValue = 0;
  let physValue = 0;
  let diffValue = 0;

  for (const r of sourceRows) {
    const qSys = Number(r.QtySistem || 0);
    const qPhys = Number(r.QtyFisik || 0);
    const adj = Number(r.Penyesuaian ?? qPhys - qSys);
    const cost = Number(r.HargaBeli || 0);
    const vSys = Number(r.NilaiSistem ?? cost * qSys);
    const vPhys = Number(r.NilaiFisik ?? cost * qPhys);
    const vDiff = Number(r.HargaPenyesuaian ?? vPhys - vSys);

    sysValue += vSys;
    physValue += vPhys;
    diffValue += vDiff;
    if (adj > 0) {
      surplusCount += 1;
      surplusQty += adj;
    } else if (adj < 0) {
      shortageCount += 1;
      shortageQty += Math.abs(adj);
    } else {
      matchCount += 1;
    }
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 13;

  const apotek = input.apotek;
  const logoSrc = sanitizeImageSrc(apotek?.logoData);
  let textStartX = marginX;

  if (logoSrc && /^data:image\/(png|jpeg|jpg);base64,/i.test(logoSrc)) {
    try {
      const imgType = /data:image\/png/i.test(logoSrc) ? 'PNG' : 'JPEG';
      doc.addImage(logoSrc, imgType, marginX, cursorY, 14, 14);
      textStartX = marginX + 17;
    } catch {
      // Skip logo if malformed
    }
  }

  // Header Left: Apotek Info
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text((apotek?.namaApotek || 'APOTEK').toUpperCase(), textStartX, cursorY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const addrLines = doc.splitTextToSize(apotek?.alamat || '-', 90);
  doc.text(addrLines.slice(0, 2), textStartX, cursorY + 9);

  const metaLine = [
    apotek?.teleponSarana ? `Telp: ${apotek.teleponSarana}` : '',
    apotek?.nomorSIA ? `SIA: ${apotek.nomorSIA}` : '',
    apotek?.nomorSIPA ? `SIPA: ${apotek.nomorSIPA}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (metaLine) {
    doc.text(metaLine, textStartX, cursorY + (addrLines.length > 1 ? 16 : 13));
  }

  // Header Right: Document Title & No
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('BERITA ACARA STOK OPNAME', pageWidth - marginX, cursorY + 4, {align: 'right'});

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(14, 116, 144);
  doc.text(input.noOpname || 'REKAP PERIODE', pageWidth - marginX, cursorY + 9, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tanggal: ${formatDateID(input.tanggal)}`, pageWidth - marginX, cursorY + 13.5, {
    align: 'right',
  });
  if (input.petugas) {
    doc.text(`Petugas: ${input.petugas}`, pageWidth - marginX, cursorY + 17.5, {
      align: 'right',
    });
  }

  cursorY += 22;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 4;

  // Subtitle / filter note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const subtitle = `${input.title}${input.onlyDiscrepancies ? ' (Hanya Item Selisih)' : ''}${input.blindMode ? ' · Mode Hitung Buta' : ''}`;
  doc.text(subtitle, marginX, cursorY + 2);
  cursorY += 6;

  // 4-Box Summary Strip
  const boxGap = 3;
  const boxWidth = (contentWidth - boxGap * 3) / 4;
  const boxHeight = 16;

  const summaryBoxes = input.blindMode
    ? [
        {
          label: 'BATCH DIPERIKSA',
          value: `${formatNumberID(sourceRows.length)} baris`,
          sub: 'Mode hitung buta aktif',
          color: [15, 23, 42] as [number, number, number],
        },
        {
          label: 'TOTAL QTY FISIK',
          value: `${formatNumberID(sourceRows.reduce((s, r) => s + Number(r.QtyFisik || 0), 0))} unit`,
          sub: 'Hasil hitung fisik riil',
          color: [14, 116, 144] as [number, number, number],
        },
        {
          label: 'STOK SISTEM',
          value: 'Disembunyikan',
          sub: 'Hitung buta',
          color: [100, 116, 139] as [number, number, number],
        },
        {
          label: 'SELISIH',
          value: 'Disembunyikan',
          sub: 'Dihitung saat verifikasi',
          color: [100, 116, 139] as [number, number, number],
        },
      ]
    : [
        {
          label: 'BATCH DIPERIKSA',
          value: `${formatNumberID(sourceRows.length)} baris`,
          sub: `Cocok ${matchCount} · Lebih ${surplusCount} · Kurang ${shortageCount}`,
          color: [15, 23, 42] as [number, number, number],
        },
        {
          label: 'NILAI STOK SISTEM',
          value: formatRupiah(sysValue),
          sub: 'Berdasarkan HPP batch',
          color: [15, 23, 42] as [number, number, number],
        },
        {
          label: 'NILAI STOK FISIK',
          value: formatRupiah(physValue),
          sub: 'Hasil hitung fisik riil',
          color: [15, 23, 42] as [number, number, number],
        },
        {
          label: 'SELISIH NETTO (RP)',
          value: `${diffValue > 0 ? '+' : ''}${formatRupiah(diffValue)}`,
          sub: `+${formatNumberID(surplusQty)} / -${formatNumberID(shortageQty)} unit`,
          color:
            diffValue > 0
              ? ([5, 150, 105] as [number, number, number])
              : diffValue < 0
                ? ([225, 29, 72] as [number, number, number])
                : ([15, 23, 42] as [number, number, number]),
        },
      ];

  summaryBoxes.forEach((box, idx) => {
    const bx = marginX + idx * (boxWidth + boxGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(bx, cursorY, boxWidth, boxHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, bx + 2.5, cursorY + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, bx + 2.5, cursorY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.sub, bx + 2.5, cursorY + 13.8);
  });

  cursorY += boxHeight + 5;

  // Table
  const head = input.blindMode
    ? [['No', 'Produk / Kode & Rak', 'Batch & Exp', 'Qty Fisik', 'Alasan & Catatan']]
    : [
        [
          'No',
          'Produk / Kode & Rak',
          'Batch & Exp',
          'Sistem',
          'Fisik',
          'Selisih',
          'Selisih Rp',
          'Alasan & Catatan',
        ],
      ];

  const body = sourceRows.map((row, idx) => {
    const qSys = Number(row.QtySistem || 0);
    const qPhys = Number(row.QtyFisik || 0);
    const adj = Number(row.Penyesuaian ?? qPhys - qSys);
    const cost = Number(row.HargaBeli || 0);
    const valDiff = Number(row.HargaPenyesuaian ?? cost * adj);

    const prodText = [
      row.NamaProduk || String(row.ProdukID),
      `${row.KodeProduk || '-'}${row.LokasiRak ? ` · Rak ${row.LokasiRak}` : ''}`,
    ].join('\n');

    const batchText = [
      row.NoBatch || '-',
      row.Expired ? `Exp ${formatDateID(row.Expired)}` : '-',
    ].join('\n');

    const reasonText = [row.AlasanSelisih || '-', row.Catatan || ''].filter(Boolean).join('\n');

    if (input.blindMode) {
      return [String(idx + 1), prodText, batchText, formatNumberID(qPhys), reasonText];
    }

    return [
      String(idx + 1),
      prodText,
      batchText,
      formatNumberID(qSys),
      formatNumberID(qPhys),
      adj > 0 ? `+${formatNumberID(adj)}` : formatNumberID(adj),
      `${valDiff > 0 ? '+' : ''}${formatRupiah(valDiff)}`,
      reasonText,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: {left: marginX, right: marginX, bottom: 16},
    head,
    body: body.length ? body : [['-', 'Tidak ada baris data pada filter ini.', '', '', '']],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    columnStyles: input.blindMode
      ? {
          0: {cellWidth: 9, halign: 'center'},
          1: {cellWidth: 62},
          2: {cellWidth: 32},
          3: {cellWidth: 22, halign: 'right', fontStyle: 'bold'},
          4: {cellWidth: 'auto'},
        }
      : {
          0: {cellWidth: 8, halign: 'center'},
          1: {cellWidth: 46},
          2: {cellWidth: 25},
          3: {cellWidth: 14, halign: 'right'},
          4: {cellWidth: 14, halign: 'right', fontStyle: 'bold'},
          5: {cellWidth: 15, halign: 'right', fontStyle: 'bold'},
          6: {cellWidth: 24, halign: 'right'},
          7: {cellWidth: 'auto'},
        },
    didParseCell: (hookData) => {
      if (input.blindMode || hookData.section !== 'body') return;
      if (hookData.column.index === 5 || hookData.column.index === 6) {
        const rawText = String(hookData.cell.text[0] || '');
        if (rawText.startsWith('+')) {
          hookData.cell.styles.textColor = [5, 150, 105];
        } else if (rawText.startsWith('-')) {
          hookData.cell.styles.textColor = [225, 29, 72];
        }
      }
    },
  });

  const docWithTable = doc as unknown as {lastAutoTable?: {finalY?: number}};
  let sigY = (docWithTable.lastAutoTable?.finalY || cursorY + 20) + 10;
  if (sigY + 34 > pageHeight - 12) {
    doc.addPage();
    sigY = 20;
  }

  // Signature block
  const colLeftX = marginX + contentWidth * 0.22;
  const colRightX = marginX + contentWidth * 0.78;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Petugas Pelaksana Opname,', colLeftX, sigY, {align: 'center'});
  doc.text('Mengetahui / Apoteker Penanggung Jawab,', colRightX, sigY, {align: 'center'});

  doc.setDrawColor(148, 163, 184);
  doc.line(colLeftX - 30, sigY + 18, colLeftX + 30, sigY + 18);
  doc.line(colRightX - 30, sigY + 18, colRightX + 30, sigY + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(input.petugas || '______________________', colLeftX, sigY + 22.5, {align: 'center'});
  doc.text(apotek?.apotekerNama || '______________________', colRightX, sigY + 22.5, {
    align: 'center',
  });

  if (apotek?.nomorSIPA) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`SIPA: ${apotek.nomorSIPA}`, colRightX, sigY + 26.5, {align: 'center'});
  }

  // Page numbering footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Dicetak ${new Date().toLocaleString('id-ID')} · Halaman ${p} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 7,
      {align: 'right'},
    );
  }

  const blob = doc.output('blob');
  const filename = cleanPdfFileName(
    `Laporan_Opname_${input.noOpname || input.tanggal || 'Stok'}`,
  );
  const summaryText = input.blindMode
    ? `${input.title} (${formatDateID(input.tanggal)}): ${sourceRows.length} batch diperiksa.`
    : `${input.title} (${formatDateID(input.tanggal)}): ${sourceRows.length} batch · Selisih Netto ${diffValue > 0 ? '+' : ''}${formatRupiah(diffValue)}.`;

  return {blob, filename, summaryText};
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadOpnamePdf(input: OpnamePdfExportInput): string {
  const {blob, filename} = buildOpnamePdfBlob(input);
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function shareOpnamePdf(
  input: OpnamePdfExportInput,
): Promise<{mode: 'shared' | 'downloaded'; filename: string; message: string}> {
  const {blob, filename, summaryText} = buildOpnamePdfBlob(input);

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const pdfFile = new File([blob], filename, {type: 'application/pdf'});
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({files: [pdfFile]}) : false;

      if (canShareFiles) {
        await navigator.share({
          files: [pdfFile],
          title: input.title,
          text: summaryText,
        });
        return {
          mode: 'shared',
          filename,
          message: `PDF "${filename}" berhasil dibagikan.`,
        };
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        mode: 'shared',
        filename,
        message: 'Pembagian PDF dibatalkan.',
      };
    }
  }

  triggerBlobDownload(blob, filename);
  try {
    await navigator.clipboard?.writeText(summaryText);
  } catch {
    // Ignore clipboard failure
  }
  return {
    mode: 'downloaded',
    filename,
    message: `File PDF "${filename}" diunduh (siap dibagikan ke WhatsApp/Email) dan ringkasan disalin ke clipboard.`,
  };
}
