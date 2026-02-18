
import * as pdfjsLib from 'pdfjs-dist';
import { AttendanceRecord } from '../types';

const getPdfjsInstance = () => {
  if (pdfjsLib.getDocument) return pdfjsLib;
  if ((pdfjsLib as any).default?.getDocument) return (pdfjsLib as any).default;
  return pdfjsLib;
};

const indMonthMap: Record<string, number> = {
  'jan': 0, 'feb': 1, 'mar': 2, 'apr': 3, 'mei': 4, 'jun': 5,
  'jul': 6, 'agu': 7, 'sep': 8, 'okt': 9, 'nov': 10, 'des': 11,
  'januari': 0, 'februari': 1, 'maret': 2, 'april': 3, 'juni': 5,
  'juli': 6, 'agustus': 7, 'september': 8, 'oktober': 9, 'november': 10, 'desember': 11
};

export const parseAttendanceLocally = async (arrayBuffer: ArrayBuffer): Promise<AttendanceRecord[]> => {
  const lib = getPdfjsInstance();
  const workerUrl = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js`;
  if (lib.GlobalWorkerOptions) {
    lib.GlobalWorkerOptions.workerSrc = workerUrl;
  }

  try {
    const loadingTask = lib.getDocument({ 
      data: arrayBuffer,
      useSystemFonts: true,
      disableFontFace: true
    });
    
    const pdf = await loadingTask.promise;
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items.map((item: any) => item.str || '');
      fullText += strings.join(' ') + '\n';
    }

    return processRawText(fullText);
  } catch (error) {
    console.error("PDF Parsing error:", error);
    return [];
  }
};

const processRawText = (text: string): AttendanceRecord[] => {
  const records: AttendanceRecord[] = [];
  const cleanText = text.replace(/\s+/g, ' ');

  const extractField = (label: string, fallback: string = '-') => {
    const regex = new RegExp(`${label}\\s*[:\\s]+([^\\s]+(?:\\s+[^\\s]+)*?)(?=\\s+(?:NIP|Nama|Golongan|Departemen|Jabatan|Periode|Tanggal|$))`, 'i');
    const match = cleanText.match(regex);
    return match ? match[1].trim() : fallback;
  };

  const nip = extractField('NIP');
  const nama = extractField('Nama');
  const golongan = extractField('Golongan');
  const jabatan = extractField('Jabatan');
  const unit_kerja = extractField('Departemen');

  /**
   * Row Regex untuk format Kemenkumham:
   * (Tanggal) (Bulan) (Tahun) (Hari) (Jam Masuk?) (Jam Keluar?) (Status?)
   */
  const rowRegex = /(\d{1,2})\s+(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des|Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+(\d{4})\s+([A-Za-z]+)(?:\s+(\d{2}:\d{2}(?::\d{2})?))?(?:\s+(\d{2}:\d{2}(?::\d{2})?))?(?:\s+([A-Za-z][A-Za-z\s]*))?(?=\s+\d{1,2}\s+(?:Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des|Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)|$)/gi;
  
  let match;
  while ((match = rowRegex.exec(text)) !== null) {
    const day = match[1].padStart(2, '0');
    const monthStr = match[2].toLowerCase();
    const year = match[3];
    const dayName = match[4];
    const jam_masuk = match[5] || '';
    const jam_keluar = match[6] || '';
    const status = match[7] ? match[7].trim() : '';

    const monthIdx = indMonthMap[monthStr] !== undefined ? indMonthMap[monthStr] : 0;
    const monthNumeric = (monthIdx + 1).toString().padStart(2, '0');
    const formattedDate = `${day}/${monthNumeric}/${year}`;

    const isWeekend = ['sabtu', 'minggu'].includes(dayName.toLowerCase());
    const hasAttendance = jam_masuk.length > 0 || jam_keluar.length > 0;
    
    /**
     * ATURAN UANG MAKAN:
     * Dihitung jika ada jam masuk/pulang (atau salah satu),
     * KECUALI jika:
     * 1. Status: Cuti, DL Full, Libur Nasional, Cuti Bersama
     * 2. Hari: Sabtu/Minggu
     */
    const statusLower = status.toLowerCase();
    const isExcludedStatus = 
      statusLower.includes('cuti') || 
      statusLower.includes('dl') || 
      statusLower.includes('libur') || 
      statusLower.includes('bersama');

    const isEligible = hasAttendance && !isWeekend && !isExcludedStatus;

    records.push({
      nip,
      nama,
      golongan,
      jabatan,
      unit_kerja,
      tanggal: formattedDate,
      hari: dayName,
      jam_masuk,
      jam_keluar,
      keterangan: status || '',
      is_eligible: isEligible,
      meal_allowance_amount: isEligible ? 1 : 0
    });
  }

  return records;
};
