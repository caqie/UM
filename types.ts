
export type UserRole = 'ADMIN' | 'USER';

export interface UserAccount {
  id: string;
  username: string;
  password?: string;
  role: UserRole;
  fullName: string;
}

export interface UserSession {
  username: string;
  role: UserRole;
  isLoggedIn: boolean;
  fullName: string;
}

export interface GDriveInfo {
  isConnected: boolean;
  userEmail?: string;
  userName?: string;
  userPicture?: string;
  fileId?: string;
  accessToken?: string;
}

export interface AppLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

export interface AttendanceRecord {
  nip: string;
  nama: string;
  golongan: string;
  jabatan: string;
  unit_kerja: string;
  tanggal: string;
  hari: string;
  jam_masuk: string;
  jam_keluar: string;
  keterangan: string;
  is_eligible: boolean;
  meal_allowance_amount: number;
  fileId?: string;
}

export interface ParsedFile {
  id: string;
  name: string;
  size: string;
  processedAt: string;
  recordCount: number;
  monthYear: string;
}

export interface ProcessingStatus {
  isProcessing: boolean;
  progress: number;
  message: string;
}
