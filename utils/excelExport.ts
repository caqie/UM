
import * as XLSX from 'xlsx';
import { AttendanceRecord } from '../types';

export const exportToExcel = (data: AttendanceRecord[], fileName: string) => {
  // Sheet 1: Data Absensi
  // Header: NIP Nama Golongan Jabatan Unit Kerja Tanggal Hari Jam Masuk Jam Keluar Status
  const sheet1Data = data.map(item => ({
    'NIP': item.nip,
    'Nama': item.nama,
    'Golongan': item.golongan,
    'Jabatan': item.jabatan,
    'Unit Kerja': item.unit_kerja,
    'Tanggal': item.tanggal,
    'Hari': item.hari,
    'Jam Masuk': item.jam_masuk || '-',
    'Jam Keluar': item.jam_keluar || '-',
    'Status': item.keterangan || '-' // Menampilkan status/keterangan langsung dari PDF
  }));

  // Sheet 2: Jumlah Hari Kerja
  // Header: NIP Nama Jumlah Hari Kerja
  const summaryMap: Record<string, { NIP: string, Nama: string, 'Jumlah Hari Kerja': number }> = {};
  data.forEach(item => {
    if (!summaryMap[item.nip]) {
      summaryMap[item.nip] = { 
        NIP: item.nip,
        Nama: item.nama, 
        'Jumlah Hari Kerja': 0 
      };
    }
    // Menghitung hari kerja jika ada jam masuk atau jam keluar
    if (item.jam_masuk || item.jam_keluar) {
      summaryMap[item.nip]['Jumlah Hari Kerja'] += 1;
    }
  });
  const sheet2Data = Object.values(summaryMap);

  // Sheet 3: UM (Uang Makan)
  // Header: No Nama NIP Tanggal Absensi
  // Logika: No hanya di baris pertama per nama
  const sheet3Data: any[] = [];
  
  // Kelompokkan data berdasarkan NIP untuk memproses penomoran per orang
  const groupedByNip: Record<string, AttendanceRecord[]> = {};
  data.forEach(item => {
    // Hanya masukkan data yang layak mendapatkan Uang Makan
    if (item.is_eligible) {
      if (!groupedByNip[item.nip]) {
        groupedByNip[item.nip] = [];
      }
      groupedByNip[item.nip].push(item);
    }
  });

  let globalCounter = 1;
  const nips = Object.keys(groupedByNip);

  nips.forEach(nip => {
    const personRecords = groupedByNip[nip];
    personRecords.forEach((record, index) => {
      sheet3Data.push({
        'No': index === 0 ? globalCounter : '', // Nomor hanya muncul di baris pertama per nama
        'Nama': record.nama,
        'NIP': record.nip,
        'Tanggal Absensi': record.tanggal
      });
    });
    globalCounter++;
  });

  const workbook = XLSX.utils.book_new();
  
  // Buat worksheet dari data
  const ws1 = XLSX.utils.json_to_sheet(sheet1Data);
  const ws2 = XLSX.utils.json_to_sheet(sheet2Data);
  const ws3 = XLSX.utils.json_to_sheet(sheet3Data);

  // Tambahkan worksheet ke workbook
  XLSX.utils.book_append_sheet(workbook, ws1, "Data Absensi");
  XLSX.utils.book_append_sheet(workbook, ws2, "Jumlah Hari Kerja");
  XLSX.utils.book_append_sheet(workbook, ws3, "UM");

  // Simpan file
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
};
