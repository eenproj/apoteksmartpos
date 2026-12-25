import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {todayInputDate} from './security';
import type {LicenseRecord, TenantRecord} from '../types/apotek';

function formatDateCell(raw?: string): string {
  if (!raw) return '-';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toISOString().slice(0, 10);
}

function formatExportTimestamp(): string {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getLicenseType(rec: LicenseRecord): 'Master' | 'Delegated' {
  return String(rec.LicenseType || (rec.ParentLicenseID ? 'DELEGATED' : 'MASTER')).toUpperCase() ===
    'DELEGATED'
    ? 'Delegated'
    : 'Master';
}

function isExpiringSoon(expiryRaw?: string, daysThreshold = 14): boolean {
  if (!expiryRaw) return false;
  const d = new Date(expiryRaw);
  if (Number.isNaN(d.getTime())) return false;
  const diffDays = (d.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= daysThreshold;
}

function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  metaRight: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  // Header accent band
  doc.setFillColor(14, 116, 144); // cyan-700
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(224, 242, 254);
  doc.text(subtitle, 14, 18);

  doc.setFontSize(8);
  doc.text(metaRight, pageWidth - 14, 11, {align: 'right'});
  doc.text(`Dicetak: ${formatExportTimestamp()}`, pageWidth - 14, 18, {align: 'right'});

  return 31;
}

function drawKpiStrip(
  doc: jsPDF,
  startY: number,
  items: Array<{label: string; value: string; accentRgb?: [number, number, number]}>,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 4;
  const usableWidth = pageWidth - 28;
  const cardWidth = (usableWidth - gap * (items.length - 1)) / items.length;
  const cardHeight = 16;

  items.forEach((item, idx) => {
    const x = 14 + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label.toUpperCase(), x + 4, startY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    const rgb = item.accentRgb || [15, 23, 42];
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(item.value, x + 4, startY + 12.5);
  });

  return startY + cardHeight + 6;
}

function drawPdfFooters(doc: jsPDF, leftLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(leftLabel, 14, pageHeight - 6);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - 14, pageHeight - 6, {align: 'right'});
  }
}

export function exportLicensesPdf(
  licenses: LicenseRecord[],
  orgName = 'Sistem Manajemen Apotek',
  filterNote?: string,
) {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  const total = licenses.length;
  const activeCount = licenses.filter((l) => String(l.Status || '').toUpperCase() === 'AKTIF').length;
  const inactiveCount = total - activeCount;
  const masterCount = licenses.filter((l) => getLicenseType(l) === 'Master').length;
  const delegatedCount = total - masterCount;

  const yAfterHeader = drawPdfHeader(
    doc,
    'LAPORAN RINGKASAN LISENSI PENGGUNAAN',
    `${orgName}${filterNote ? ` · Filter: ${filterNote}` : ''}`,
    `Total Data: ${total} Lisensi`,
  );

  const yAfterKpi = drawKpiStrip(doc, yAfterHeader, [
    {label: 'Total Lisensi', value: String(total)},
    {label: 'Lisensi Aktif', value: String(activeCount), accentRgb: [5, 150, 105]},
    {label: 'Master / Delegated', value: `${masterCount} / ${delegatedCount}`, accentRgb: [14, 116, 144]},
    {label: 'Nonaktif / Lainnya', value: String(inactiveCount), accentRgb: [225, 29, 72]},
  ]);

  const rows = licenses.map((l, idx) => [
    String(idx + 1),
    l.Email || '-',
    getLicenseType(l),
    l.CreatedBy || '-',
    formatDateCell(l.StartDate),
    `${Number(l.DurationDays || 0)} hr`,
    formatDateCell(l.ExpiryDate),
    String(l.Status || 'AKTIF').toUpperCase(),
  ]);

  autoTable(doc, {
    startY: yAfterKpi,
    head: [['No', 'Email Pengguna', 'Tipe', 'Pembuat', 'Mulai', 'Durasi', 'Berakhir', 'Status']],
    body: rows.length > 0 ? rows : [['-', 'Tidak ada data lisensi.', '-', '-', '-', '-', '-', '-']],
    theme: 'striped',
    margin: {left: 14, right: 14, bottom: 14},
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 3,
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.6,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: {halign: 'center', cellWidth: 10},
      1: {cellWidth: 74},
      2: {halign: 'center', cellWidth: 24},
      3: {cellWidth: 58},
      4: {halign: 'center', cellWidth: 26},
      5: {halign: 'right', cellWidth: 20},
      6: {halign: 'center', cellWidth: 26},
      7: {halign: 'center', cellWidth: 28, fontStyle: 'bold'},
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 7) {
        const val = String(data.cell.raw || '').toUpperCase();
        if (val === 'AKTIF') data.cell.styles.textColor = [5, 150, 105];
        else if (val !== '-') data.cell.styles.textColor = [225, 29, 72];
      }
      if (data.section === 'body' && data.column.index === 2) {
        const val = String(data.cell.raw || '');
        if (val === 'Master') data.cell.styles.textColor = [14, 116, 144];
        else if (val === 'Delegated') data.cell.styles.textColor = [79, 70, 229];
      }
    },
  });

  drawPdfFooters(doc, `${orgName} · Laporan Ringkasan Lisensi Penggunaan`);
  doc.save(`laporan_lisensi_${todayInputDate()}.pdf`);
}

export function exportLicensesExcel(licenses: LicenseRecord[], filterNote?: string) {
  const total = licenses.length;
  const activeCount = licenses.filter((l) => String(l.Status || '').toUpperCase() === 'AKTIF').length;
  const inactiveCount = total - activeCount;
  const masterCount = licenses.filter((l) => getLicenseType(l) === 'Master').length;
  const delegatedCount = total - masterCount;
  const soonCount = licenses.filter(
    (l) => String(l.Status || '').toUpperCase() === 'AKTIF' && isExpiringSoon(l.ExpiryDate, 14),
  ).length;

  const summaryRows = [
    ['Ringkasan Laporan Lisensi Penggunaan', ''],
    ['Tanggal Ekspor', formatExportTimestamp()],
    ['Filter Pencarian', filterNote || 'Semua Data'],
    ['', ''],
    ['Indikator', 'Nilai'],
    ['Total Lisensi', total],
    ['Lisensi Aktif', activeCount],
    ['Lisensi Nonaktif / Lainnya', inactiveCount],
    ['Lisensi Master', masterCount],
    ['Lisensi Delegated', delegatedCount],
    ['Segera Berakhir (<= 14 hari)', soonCount],
  ];

  const dataRows = licenses.map((l, idx) => ({
    No: idx + 1,
    'ID Lisensi': l.LicenseID || '',
    Email: l.Email || '',
    Tipe: getLicenseType(l),
    'Parent License ID': l.ParentLicenseID || '-',
    Pembuat: l.CreatedBy || '-',
    'Mulai Berlaku': formatDateCell(l.StartDate),
    'Durasi (Hari)': Number(l.DurationDays || 0),
    'Tanggal Berakhir': formatDateCell(l.ExpiryDate),
    Status: String(l.Status || 'AKTIF').toUpperCase(),
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{wch: 30}, {wch: 28}];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const wsData = XLSX.utils.json_to_sheet(
    dataRows.length > 0
      ? dataRows
      : [
          {
            No: '',
            'ID Lisensi': '',
            Email: 'Tidak ada data lisensi',
            Tipe: '',
            'Parent License ID': '',
            Pembuat: '',
            'Mulai Berlaku': '',
            'Durasi (Hari)': '',
            'Tanggal Berakhir': '',
            Status: '',
          },
        ],
  );
  wsData['!cols'] = [
    {wch: 5},
    {wch: 20},
    {wch: 30},
    {wch: 12},
    {wch: 20},
    {wch: 26},
    {wch: 14},
    {wch: 13},
    {wch: 16},
    {wch: 13},
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Lisensi');
  XLSX.writeFile(wb, `laporan_lisensi_${todayInputDate()}.xlsx`);
}

export function exportTenantsPdf(
  tenants: TenantRecord[],
  orgName = 'Sistem Manajemen Apotek',
  filterNote?: string,
) {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  const total = tenants.length;
  const activeCount = tenants.filter((t) => String(t.status || '').toUpperCase() === 'AKTIF').length;
  const inactiveCount = total - activeCount;
  const customCount = tenants.filter(
    (t) => String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM',
  ).length;
  const allModeCount = total - customCount;

  const yAfterHeader = drawPdfHeader(
    doc,
    'LAPORAN RINGKASAN MANAJEMEN TOKO (TENANT)',
    `${orgName}${filterNote ? ` · Filter: ${filterNote}` : ''}`,
    `Total Data: ${total} Toko`,
  );

  const yAfterKpi = drawKpiStrip(doc, yAfterHeader, [
    {label: 'Total Toko', value: String(total)},
    {label: 'Toko Aktif', value: String(activeCount), accentRgb: [5, 150, 105]},
    {label: 'Semua / Kustom Modul', value: `${allModeCount} / ${customCount}`, accentRgb: [14, 116, 144]},
    {label: 'Nonaktif', value: String(inactiveCount), accentRgb: [225, 29, 72]},
  ]);

  const rows = tenants.map((t, idx) => {
    const isCustom = String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM';
    const enabledCount = Number(t.enabledFeaturesCount ?? t.totalFeaturesCount ?? 0);
    const totalCount = Number(t.totalFeaturesCount ?? 0);
    return [
      String(idx + 1),
      t.code || '-',
      t.name || '-',
      t.adminEmail || '-',
      isCustom ? 'Kustom' : 'Semua Modul',
      totalCount > 0 ? `${enabledCount} / ${totalCount}` : '-',
      String(t.status || '-').toUpperCase(),
    ];
  });

  autoTable(doc, {
    startY: yAfterKpi,
    head: [['No', 'Kode Toko', 'Nama Toko / Apotek', 'Email Admin', 'Mode Modul', 'Fitur Aktif', 'Status']],
    body: rows.length > 0 ? rows : [['-', '-', 'Tidak ada data toko.', '-', '-', '-', '-']],
    theme: 'striped',
    margin: {left: 14, right: 14, bottom: 14},
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      cellPadding: 3,
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.6,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: {halign: 'center', cellWidth: 10},
      1: {cellWidth: 32, fontStyle: 'bold'},
      2: {cellWidth: 68},
      3: {cellWidth: 74},
      4: {halign: 'center', cellWidth: 30},
      5: {halign: 'center', cellWidth: 26},
      6: {halign: 'center', cellWidth: 28, fontStyle: 'bold'},
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 6) {
        const val = String(data.cell.raw || '').toUpperCase();
        if (val === 'AKTIF') data.cell.styles.textColor = [5, 150, 105];
        else if (val !== '-') data.cell.styles.textColor = [225, 29, 72];
      }
      if (data.section === 'body' && data.column.index === 4) {
        const val = String(data.cell.raw || '');
        if (val === 'Kustom') data.cell.styles.textColor = [180, 83, 9];
      }
    },
  });

  drawPdfFooters(doc, `${orgName} · Laporan Ringkasan Manajemen Toko (Tenant)`);
  doc.save(`laporan_tenant_${todayInputDate()}.pdf`);
}

export function exportTenantsExcel(tenants: TenantRecord[], filterNote?: string) {
  const total = tenants.length;
  const activeCount = tenants.filter((t) => String(t.status || '').toUpperCase() === 'AKTIF').length;
  const inactiveCount = total - activeCount;
  const customCount = tenants.filter(
    (t) => String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM',
  ).length;
  const allModeCount = total - customCount;

  const summaryRows = [
    ['Ringkasan Laporan Manajemen Toko (Tenant)', ''],
    ['Tanggal Ekspor', formatExportTimestamp()],
    ['Filter Pencarian', filterNote || 'Semua Data'],
    ['', ''],
    ['Indikator', 'Nilai'],
    ['Total Toko Terdaftar', total],
    ['Toko Aktif', activeCount],
    ['Toko Nonaktif', inactiveCount],
    ['Mode Semua Modul', allModeCount],
    ['Mode Modul Kustom', customCount],
  ];

  const dataRows = tenants.map((t, idx) => {
    const isCustom = String(t.moduleMode || 'ALL').toUpperCase() === 'CUSTOM';
    const enabledCount = Number(t.enabledFeaturesCount ?? t.totalFeaturesCount ?? 0);
    const totalCount = Number(t.totalFeaturesCount ?? 0);
    return {
      No: idx + 1,
      'Kode Toko': t.code || '',
      'Nama Toko / Apotek': t.name || '',
      'Email Admin': t.adminEmail || '-',
      'Mode Modul': isCustom ? 'Kustom' : 'Semua Modul',
      'Fitur Aktif': enabledCount,
      'Total Fitur': totalCount,
      Status: String(t.status || '').toUpperCase(),
    };
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{wch: 30}, {wch: 28}];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const wsData = XLSX.utils.json_to_sheet(
    dataRows.length > 0
      ? dataRows
      : [
          {
            No: '',
            'Kode Toko': '',
            'Nama Toko / Apotek': 'Tidak ada data toko',
            'Email Admin': '',
            'Mode Modul': '',
            'Fitur Aktif': '',
            'Total Fitur': '',
            Status: '',
          },
        ],
  );
  wsData['!cols'] = [
    {wch: 5},
    {wch: 18},
    {wch: 30},
    {wch: 30},
    {wch: 15},
    {wch: 12},
    {wch: 12},
    {wch: 13},
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Daftar Toko');
  XLSX.writeFile(wb, `laporan_tenant_${todayInputDate()}.xlsx`);
}
