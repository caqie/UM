
import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { 
  FileText, Upload, Download, Trash2, CheckCircle2, 
  AlertCircle, Loader2, ShieldCheck, 
  Files, History, CopyX, Info, Search, Users, X, Eye, 
  ChevronLeft, ChevronRight, FolderOpen, Globe, Wifi, WifiOff, RefreshCw, Settings, Link,
  LogIn, LogOut, User as UserIcon, Lock, ShieldAlert, LayoutDashboard, ScrollText, UserPlus, Database, Cloud,
  ArrowUpDown, ChevronUp, ChevronDown
} from 'lucide-react';
import { AttendanceRecord, ProcessingStatus, ParsedFile, UserSession, UserRole, UserAccount, AppLog, GDriveInfo } from './types';
import { parseAttendanceLocally } from './utils/localPdfParser';
import { exportToExcel } from './utils/excelExport';

// --- GOOGLE DRIVE CONFIG ---
const CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID'; 
const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

const App: React.FC = () => {
  // --- STATE MANAGEMENT ---
  const [view, setView] = useState<'dashboard' | 'users' | 'logs' | 'settings'>('dashboard');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  
  // Sorting for History Table
  const [historySort, setHistorySort] = useState<{ key: keyof ParsedFile; direction: 'asc' | 'desc' }>({
    key: 'processedAt',
    direction: 'desc'
  });

  // Users List (Simulated DB)
  const [userAccounts, setUserAccounts] = useState<UserAccount[]>(() => {
    const saved = localStorage.getItem('um_accounts');
    if (!saved) {
      const defaultAdmin: UserAccount = { id: '1', username: 'admin', password: 'admin123', role: 'ADMIN', fullName: 'Super Admin' };
      const defaultUser: UserAccount = { id: '2', username: 'user', password: 'user123', role: 'USER', fullName: 'Staff Operasional' };
      return [defaultAdmin, defaultUser];
    }
    return JSON.parse(saved);
  });

  // Auth Session
  const [auth, setAuth] = useState<UserSession>(() => {
    const saved = localStorage.getItem('um_auth');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return { username: '', role: 'USER', isLoggedIn: false, fullName: '' };
      }
    }
    return { username: '', role: 'USER', isLoggedIn: false, fullName: '' };
  });

  // Google Drive State
  const [gdrive, setGdrive] = useState<GDriveInfo>(() => {
    const saved = localStorage.getItem('um_gdrive');
    return saved ? JSON.parse(saved) : { isConnected: false };
  });

  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');

  // Logs
  const [logs, setLogs] = useState<AppLog[]>(() => {
    const saved = localStorage.getItem('um_logs');
    return saved ? JSON.parse(saved) : [];
  });

  // Data
  const [records, setRecords] = useState<AttendanceRecord[]>(() => {
    const saved = localStorage.getItem('um_records');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [history, setHistory] = useState<ParsedFile[]>(() => {
    const saved = localStorage.getItem('um_history');
    return saved ? JSON.parse(saved) : [];
  });

  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [status, setStatus] = useState<ProcessingStatus>({ isProcessing: false, progress: 0, message: '' });
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNip, setSelectedNip] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newUserForm, setNewUserForm] = useState({ username: '', fullName: '', password: '', role: 'USER' as UserRole });

  // --- PERSISTENCE ---
  useEffect(() => {
    if (isLoggingOut) return;
    
    if (auth.isLoggedIn) {
      localStorage.setItem('um_auth', JSON.stringify(auth));
    }
    localStorage.setItem('um_records', JSON.stringify(records));
    localStorage.setItem('um_history', JSON.stringify(history));
    localStorage.setItem('um_accounts', JSON.stringify(userAccounts));
    localStorage.setItem('um_logs', JSON.stringify(logs));
    localStorage.setItem('um_gdrive', JSON.stringify(gdrive));
  }, [records, history, auth, userAccounts, logs, gdrive, isLoggingOut]);

  // --- LOGGING HELPER ---
  const addLog = useCallback((action: string, details: string) => {
    const newLog: AppLog = {
      id: crypto.randomUUID(),
      timestamp: new Date().toLocaleString('id-ID'),
      user: auth.fullName || 'System',
      action,
      details
    };
    setLogs(prev => [newLog, ...prev].slice(0, 100));
  }, [auth.fullName]);

  // --- GOOGLE DRIVE SYNC LOGIC ---
  const syncWithGDrive = useCallback(async (manualRecords?: AttendanceRecord[], manualHistory?: ParsedFile[]) => {
    if (!gdrive.isConnected || !gdrive.accessToken) return;
    
    setIsSyncing(true);
    try {
      const fileName = 'UangMakan_Sync_Data.json';
      let fileId = gdrive.fileId;

      if (!fileId) {
        const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=name='${fileName}' and trashed=false`, {
          headers: { Authorization: `Bearer ${gdrive.accessToken}` }
        });
        const searchData = await searchRes.json();
        if (searchData.files && searchData.files.length > 0) {
          fileId = searchData.files[0].id;
          setGdrive(prev => ({ ...prev, fileId }));
        }
      }

      const currentRecords = manualRecords || records;
      const currentHistory = manualHistory || history;

      if (fileId) {
        const getRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
          headers: { Authorization: `Bearer ${gdrive.accessToken}` }
        });
        
        if (getRes.ok) {
          const cloudData = await getRes.json();
          const mergedRecords = [...currentRecords];
          cloudData.records.forEach((r: any) => {
            if (!mergedRecords.some(lr => lr.nip === r.nip && lr.tanggal === r.tanggal && lr.fileId === r.fileId)) {
              mergedRecords.push(r);
            }
          });
          const mergedHistory = [...currentHistory];
          cloudData.history.forEach((h: any) => {
            if (!mergedHistory.some(lh => lh.id === h.id)) mergedHistory.push(h);
          });

          setRecords(mergedRecords);
          setHistory(mergedHistory);

          const metadata = { name: fileName, mimeType: 'application/json' };
          const content = JSON.stringify({ records: mergedRecords, history: mergedHistory });
          const form = new FormData();
          form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
          form.append('file', new Blob([content], { type: 'application/json' }));

          await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${gdrive.accessToken}` },
            body: form
          });
        }
      } else {
        const metadata = { name: fileName, mimeType: 'application/json' };
        const content = JSON.stringify({ records: currentRecords, history: currentHistory });
        const form = new FormData();
        form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        form.append('file', new Blob([content], { type: 'application/json' }));

        const createRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${gdrive.accessToken}` },
          body: form
        });
        const createData = await createRes.json();
        setGdrive(prev => ({ ...prev, fileId: createData.id }));
      }

      setLastSynced(new Date().toLocaleTimeString('id-ID'));
      if (manualRecords) addLog('Sync GDrive', 'Data berhasil diperbarui ke Drive.');
    } catch (err) {
      console.error('GDrive Sync Error:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [gdrive, records, history, addLog]);

  const connectGDrive = () => {
    if (!(window as any).google) {
      alert("Google Library belum dimuat. Mohon tunggu atau refresh halaman.");
      return;
    }
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: (response: any) => {
        if (response.access_token) {
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${response.access_token}` }
          })
          .then(res => res.json())
          .then(userInfo => {
            setGdrive({
              isConnected: true,
              accessToken: response.access_token,
              userEmail: userInfo.email,
              userName: userInfo.name,
              userPicture: userInfo.picture
            });
            addLog('Connect GDrive', `Aplikasi terhubung ke Drive: ${userInfo.email}`);
          });
        }
      },
    });
    client.requestAccessToken();
  };

  const disconnectGDrive = () => {
    setGdrive({ isConnected: false, accessToken: undefined });
    addLog('Disconnect GDrive', 'Koneksi Google Drive diputus.');
  };

  useEffect(() => {
    if (gdrive.isConnected && auth.isLoggedIn) {
      const timer = setTimeout(() => syncWithGDrive(), 1000);
      return () => clearTimeout(timer);
    }
  }, [gdrive.isConnected, auth.isLoggedIn, syncWithGDrive]);

  // --- AUTH HANDLERS ---
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const user = userAccounts.find(u => u.username === loginForm.username && u.password === loginForm.password);
    if (user) {
      setAuth({ username: user.username, role: user.role, isLoggedIn: true, fullName: user.fullName });
      addLog('Login', `User ${user.username} masuk.`);
    } else {
      setLoginError('Username atau Password salah!');
    }
  };

  const handleLogout = useCallback(() => {
    if (window.confirm("Apakah Anda yakin ingin keluar dari aplikasi?")) {
      setIsLoggingOut(true);
      
      addLog('Logout', `User ${auth.username} keluar.`);
      
      setTimeout(() => {
        localStorage.removeItem('um_auth');
        setAuth({ username: '', role: 'USER', isLoggedIn: false, fullName: '' });
        setGdrive(prev => ({ ...prev, accessToken: undefined }));
        setView('dashboard');
        setIsLoggingOut(false);
      }, 500);
    }
  }, [auth.username, addLog]);

  // --- DATA HANDLERS ---
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files) as File[];
    const uniqueFiles = fileArray.filter(f => !history.some(h => h.name === f.name));
    if (uniqueFiles.length === 0) { alert("File sudah ada."); return; }

    setStatus({ isProcessing: true, progress: 0, message: 'Memulai...' });
    let allNewRecords: AttendanceRecord[] = [];
    let newHistoryEntries: ParsedFile[] = [];

    for (let i = 0; i < uniqueFiles.length; i++) {
      const file = uniqueFiles[i];
      setStatus({ isProcessing: true, progress: Math.round((i / uniqueFiles.length) * 100), message: file.name });
      try {
        const arrayBuffer = await file.arrayBuffer();
        const parsed = await parseAttendanceLocally(arrayBuffer);
        if (parsed.length > 0) {
          const fileId = crypto.randomUUID();
          const taggedRecords = parsed.map(r => ({ ...r, fileId }));
          allNewRecords = [...allNewRecords, ...taggedRecords];
          const parts = parsed[0].tanggal.split('/');
          const monthYear = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(parseInt(parts[2]), parseInt(parts[1])-1));
          newHistoryEntries.push({
            id: fileId, name: file.name, size: (file.size / 1024).toFixed(1) + 'KB',
            processedAt: new Date().toLocaleString('id-ID'), recordCount: taggedRecords.length, monthYear
          });
        }
      } catch (err) { console.error(err); }
    }

    const updatedRecords = [...records, ...allNewRecords];
    const updatedHistory = [...history, ...newHistoryEntries];
    setRecords(updatedRecords);
    setHistory(updatedHistory);
    setStatus({ isProcessing: false, progress: 100, message: 'Selesai!' });
    addLog('Upload PDF', `Memproses ${uniqueFiles.length} file.`);
    if (gdrive.isConnected) syncWithGDrive(updatedRecords, updatedHistory);
  };

  const deleteFile = (fileId: string) => {
    if (window.confirm("Hapus riwayat file ini? Data terkait di ringkasan juga akan terhapus.")) {
      const file = history.find(h => h.id === fileId);
      const updatedRecords = records.filter((r) => r.fileId !== fileId);
      const updatedHistory = history.filter(h => h.id !== fileId);
      setRecords(updatedRecords);
      setHistory(updatedHistory);
      addLog('Hapus File', `Menghapus riwayat: ${file?.name}`);
      if (gdrive.isConnected) syncWithGDrive(updatedRecords, updatedHistory);
    }
  };

  // --- FILTERS & SORTING ---
  const sortedHistory = useMemo(() => {
    const sorted = [...history].sort((a, b) => {
      let valA = a[historySort.key];
      let valB = b[historySort.key];
      
      if (historySort.key === 'recordCount') {
        return historySort.direction === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
      }
      
      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
      
      if (valA < valB) return historySort.direction === 'asc' ? -1 : 1;
      if (valA > valB) return historySort.direction === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [history, historySort]);

  const toggleHistorySort = (key: keyof ParsedFile) => {
    setHistorySort(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const summaryPerPegawai = useMemo(() => {
    const summary: Record<string, any> = {};
    records.forEach(rec => {
      if (!summary[rec.nip]) summary[rec.nip] = { nama: rec.nama, nip: rec.nip, totalDays: 0, totalUangMakan: 0 };
      summary[rec.nip].totalDays += 1;
      if (rec.is_eligible) summary[rec.nip].totalUangMakan += 1;
    });
    let result = Object.values(summary);
    if (searchTerm.trim()) {
      const lowSearch = searchTerm.toLowerCase();
      result = result.filter(s => s.nama.toLowerCase().includes(lowSearch) || s.nip.includes(lowSearch));
    }
    return result;
  }, [records, searchTerm]);

  const isAdmin = auth.role === 'ADMIN';

  // --- LOGIN VIEW ---
  if (!auth.isLoggedIn || isLoggingOut) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 bg-[radial-gradient(circle_at_top_left,_var(--tw-gradient-stops))] from-indigo-900/20 via-slate-900 to-slate-950">
        <div className="w-full max-w-md animate-in fade-in zoom-in duration-500">
          <div className="flex flex-col items-center mb-10">
            <div className="p-4 bg-indigo-600 rounded-3xl shadow-2xl mb-4 animate-bounce"><FileText className="w-10 h-10 text-white" /></div>
            <h1 className="text-3xl font-black text-white tracking-tight">UangMakan</h1>
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.3em] mt-2">DJKI Attendance Intelligence</p>
          </div>
          
          {isLoggingOut ? (
            <div className="bg-white/10 backdrop-blur-xl border border-white/10 p-12 rounded-[2.5rem] shadow-2xl text-center space-y-4">
               <Loader2 className="w-12 h-12 text-indigo-400 animate-spin mx-auto" />
               <p className="text-white font-black uppercase tracking-widest text-xs">Menutup Sesi...</p>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="bg-white/10 backdrop-blur-xl border border-white/10 p-8 rounded-[2.5rem] shadow-2xl space-y-6">
              <div className="space-y-4">
                <div className="relative">
                  <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input type="text" placeholder="Username" value={loginForm.username} onChange={e => setLoginForm({...loginForm, username: e.target.value})} className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-2xl text-white outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold" required />
                </div>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input type="password" placeholder="Password" value={loginForm.password} onChange={e => setLoginForm({...loginForm, password: e.target.value})} className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-2xl text-white outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold" required />
                </div>
              </div>
              {loginError && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs font-bold flex gap-2"><ShieldAlert className="w-4 h-4" /> {loginError}</div>}
              <button type="submit" className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black text-sm tracking-widest uppercase shadow-xl transition-all flex items-center justify-center gap-2 active:scale-[0.98]"><LogIn className="w-4 h-4" /> Masuk Aplikasi</button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* SIDEBAR */}
      <aside className="w-72 bg-slate-900 text-slate-300 flex flex-col fixed h-full z-40 shadow-2xl">
        <div className="p-8 flex items-center gap-4">
          <div className="p-3 bg-indigo-600 rounded-2xl shadow-lg shadow-indigo-600/20"><FileText className="w-7 h-7 text-white" /></div>
          <div>
            <h1 className="text-xl font-black text-white tracking-tight leading-none">UangMakan</h1>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1.5">v3.5 DJKI</p>
          </div>
        </div>
        
        <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto custom-scrollbar">
          <button onClick={() => setView('dashboard')} className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold transition-all ${view === 'dashboard' ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-600/10' : 'hover:bg-white/5'}`}>
            <LayoutDashboard className="w-5 h-5" /> Dashboard
          </button>
          
          {isAdmin && (
            <>
              <div className="pt-6 pb-2 px-5 text-[10px] font-black text-slate-500 uppercase tracking-widest">Administrator</div>
              <button onClick={() => setView('users')} className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold transition-all ${view === 'users' ? 'bg-indigo-600 text-white shadow-xl' : 'hover:bg-white/5'}`}>
                <Users className="w-5 h-5" /> Manajemen User
              </button>
              <button onClick={() => setView('logs')} className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold transition-all ${view === 'logs' ? 'bg-indigo-600 text-white shadow-xl' : 'hover:bg-white/5'}`}>
                <ScrollText className="w-5 h-5" /> Log Aktivitas
              </button>
              <button onClick={() => setView('settings')} className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold transition-all ${view === 'settings' ? 'bg-indigo-600 text-white shadow-xl' : 'hover:bg-white/5'}`}>
                <Settings className="w-5 h-5" /> Pengaturan
              </button>
            </>
          )}
        </nav>

        <div className="p-6 border-t border-white/5 space-y-4">
          {gdrive.isConnected && (
            <div className="bg-white/5 p-4 rounded-2xl flex items-center gap-3">
              {gdrive.userPicture ? <img src={gdrive.userPicture} className="w-8 h-8 rounded-full border border-white/10" alt="profile" /> : <div className="w-8 h-8 bg-indigo-500 rounded-full" />}
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-black text-emerald-400 uppercase leading-none mb-1 flex items-center gap-1"><Cloud className="w-2.5 h-2.5" /> Cloud Active</div>
                <div className="text-[11px] font-bold text-white truncate">{gdrive.userEmail}</div>
              </div>
            </div>
          )}
          <div className="bg-white/5 p-4 rounded-2xl">
            <div className="text-[10px] font-black text-slate-500 uppercase mb-1">Signed in as</div>
            <div className="text-sm font-bold text-white truncate">{auth.fullName}</div>
            <div className="text-[10px] text-indigo-400 font-black uppercase mt-0.5">{auth.role}</div>
          </div>
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-5 py-4 rounded-2xl text-sm font-bold text-red-400 hover:bg-red-400/10 transition-all active:scale-[0.98]">
            <LogOut className="w-5 h-5" /> Logout
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 ml-72 p-10 relative">
        <div className="flex items-center justify-between mb-10">
          <div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight capitalize">{view}</h2>
            <p className="text-slate-500 text-sm font-medium">Pengolahan Data Kehadiran DJKI Kemenkumham RI.</p>
          </div>
          <div className="flex items-center gap-3">
             {gdrive.isConnected && (
               <div className="hidden md:flex flex-col items-end mr-4">
                 <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase ${isSyncing ? 'text-indigo-500' : 'text-emerald-500'}`}>
                   {isSyncing ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                   {isSyncing ? 'Syncing...' : 'Synced'}
                 </div>
                 {lastSynced && <div className="text-[9px] font-bold text-slate-400">{lastSynced}</div>}
               </div>
             )}
             <button onClick={() => exportToExcel(records, `Rekap_UM_${new Date().toISOString().slice(0, 10)}`)} className="flex items-center gap-2 px-6 py-3.5 bg-slate-900 text-white rounded-2xl hover:bg-slate-800 transition-all shadow-xl text-sm font-black active:scale-[0.98]"><Download className="w-4 h-4" /> Export Excel</button>
             <button onClick={handleLogout} className="p-3.5 bg-red-500 text-white rounded-2xl hover:bg-red-600 transition-all shadow-xl active:scale-[0.98] group relative" title="Keluar">
                <LogOut className="w-5 h-5" />
                <span className="absolute -bottom-10 right-0 bg-slate-900 text-white text-[10px] font-black px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity uppercase tracking-widest whitespace-nowrap z-50">Keluar</span>
             </button>
          </div>
        </div>

        {view === 'dashboard' && (
          <div className="grid grid-cols-12 gap-10">
            {/* Left Column: Upload & History */}
            <div className="col-span-12 lg:col-span-5 space-y-10">
              <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200 shadow-sm relative overflow-hidden">
                <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2"><Upload className="w-3.5 h-3.5" /> Upload Laporan</h3>
                <label className={`relative flex flex-col items-center justify-center w-full h-44 border-2 border-dashed rounded-[2rem] cursor-pointer transition-all ${status.isProcessing ? 'opacity-50' : 'bg-slate-50 border-slate-200 hover:bg-indigo-50 hover:border-indigo-400'}`}>
                  <div className="text-center p-6">
                    <div className="p-4 bg-white rounded-2xl shadow-sm mb-3 inline-block"><Database className="w-8 h-8 text-indigo-600" /></div>
                    <p className="text-sm text-slate-900 font-black">Pilih File PDF</p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase mt-1">Laporan Absensi Harian</p>
                  </div>
                  <input ref={fileInputRef} type="file" className="hidden" accept=".pdf" multiple onChange={handleFileUpload} disabled={status.isProcessing} />
                </label>
                {status.isProcessing && (
                  <div className="mt-6">
                    <div className="flex justify-between text-[10px] font-black text-indigo-600 uppercase mb-2"><span>{status.message}</span><span>{status.progress}%</span></div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden"><div className="bg-indigo-600 h-full transition-all duration-300 shadow-lg" style={{ width: `${status.progress}%` }} /></div>
                  </div>
                )}
              </div>

              {/* History Table - NOW SORTABLE */}
              <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xs font-black text-slate-400 uppercase flex items-center gap-2"><History className="w-3.5 h-3.5" /> Riwayat Berkas</h3>
                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{history.length} Berkas</div>
                </div>
                
                <div className="overflow-hidden rounded-2xl border border-slate-100">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50">
                      <tr className="text-[9px] uppercase font-black text-slate-400 tracking-wider">
                        <th className="px-4 py-4 cursor-pointer hover:text-indigo-600 transition-colors" onClick={() => toggleHistorySort('name')}>
                          <div className="flex items-center gap-1.5">
                            Nama File {historySort.key === 'name' && (historySort.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                          </div>
                        </th>
                        <th className="px-4 py-4 cursor-pointer hover:text-indigo-600 transition-colors" onClick={() => toggleHistorySort('processedAt')}>
                          <div className="flex items-center gap-1.5">
                            Waktu {historySort.key === 'processedAt' && (historySort.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                          </div>
                        </th>
                        <th className="px-4 py-4 cursor-pointer hover:text-indigo-600 transition-colors text-center" onClick={() => toggleHistorySort('recordCount')}>
                          <div className="flex items-center justify-center gap-1.5">
                            Baris {historySort.key === 'recordCount' && (historySort.direction === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
                          </div>
                        </th>
                        <th className="px-4 py-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedHistory.length === 0 ? (
                        <tr><td colSpan={4} className="py-20 text-center text-xs text-slate-400 font-black italic">Belum ada file terproses.</td></tr>
                      ) : (
                        sortedHistory.map(file => (
                          <tr key={file.id} className="hover:bg-indigo-50/10 group transition-colors">
                            <td className="px-4 py-4">
                              <div className="text-[11px] font-black text-slate-800 truncate max-w-[120px]">{file.name}</div>
                              <div className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">{file.monthYear}</div>
                            </td>
                            <td className="px-4 py-4 text-[10px] text-slate-500 font-medium">{file.processedAt.split(',')[0]}</td>
                            <td className="px-4 py-4 text-center">
                              <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-black">{file.recordCount}</span>
                            </td>
                            <td className="px-4 py-4 text-right">
                              <button onClick={() => deleteFile(file.id)} className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all opacity-0 group-hover:opacity-100">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right Column: Employees Summary */}
            <div className="col-span-12 lg:col-span-7">
              <div className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm overflow-hidden flex flex-col h-full min-h-[800px]">
                <div className="p-8 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-3"><Users className="w-6 h-6 text-indigo-600" /> Ringkasan Pegawai</h3>
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input type="text" placeholder="Cari NIP atau Nama..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-11 pr-5 py-3 border border-slate-200 rounded-2xl bg-slate-50 text-xs font-bold outline-none w-72 focus:ring-2 focus:ring-indigo-500/20 transition-all shadow-inner" />
                  </div>
                </div>
                <div className="flex-1 overflow-auto custom-scrollbar">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-100 sticky top-0 z-10">
                      <tr className="text-[10px] uppercase font-black text-slate-400 tracking-widest">
                        <th className="px-8 py-5">Nama & NIP</th>
                        <th className="px-8 py-5 text-center">Kehadiran</th>
                        <th className="px-8 py-5 text-center">UM Layak</th>
                        <th className="px-8 py-5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summaryPerPegawai.map(p => (
                        <tr key={p.nip} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-8 py-5">
                            <div className="font-black text-slate-900 text-sm truncate max-w-[280px]">{p.nama}</div>
                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-tighter mt-0.5">NIP: {p.nip}</div>
                          </td>
                          <td className="px-8 py-5 text-center font-black text-slate-600 text-xs">{p.totalDays} Hari</td>
                          <td className="px-8 py-5 text-center">
                            <span className="px-4 py-1.5 bg-emerald-50 text-emerald-700 rounded-xl text-[11px] font-black border border-emerald-100 shadow-sm">{p.totalUangMakan}</span>
                          </td>
                          <td className="px-8 py-5 text-right">
                            <button onClick={() => setSelectedNip(p.nip)} className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl hover:bg-indigo-600 hover:text-white transition-all shadow-sm active:scale-90">
                              <Eye className="w-4.5 h-4.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {summaryPerPegawai.length === 0 && (
                        <tr><td colSpan={4} className="px-8 py-20 text-center text-slate-400 font-bold italic">Tidak ada data pegawai yang ditemukan.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {view === 'users' && isAdmin && (
          <div className="grid grid-cols-12 gap-10 animate-in slide-in-from-bottom-4">
            <div className="col-span-12 lg:col-span-4">
              <div className="bg-white p-10 rounded-[3rem] border border-slate-200 shadow-sm">
                <h3 className="text-2xl font-black text-slate-900 mb-8 flex items-center gap-4"><UserPlus className="w-8 h-8 text-indigo-600" /> Tambah User</h3>
                <form onSubmit={(e) => {
                  e.preventDefault();
                  const newUser = { id: crypto.randomUUID(), ...newUserForm };
                  setUserAccounts(prev => [...prev, newUser]);
                  addLog('User Created', `User baru ditambahkan: ${newUser.username}`);
                  setNewUserForm({ username: '', fullName: '', password: '', role: 'USER' });
                }} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nama Lengkap</label>
                    <input type="text" value={newUserForm.fullName} onChange={e => setNewUserForm({...newUserForm, fullName: e.target.value})} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500/20" placeholder="Contoh: Budi Santoso" required />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ID Username</label>
                    <input type="text" value={newUserForm.username} onChange={e => setNewUserForm({...newUserForm, username: e.target.value})} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500/20" placeholder="Contoh: budi.s" required />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Akses Kata Sandi</label>
                    <input type="password" value={newUserForm.password} onChange={e => setNewUserForm({...newUserForm, password: e.target.value})} className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500/20" placeholder="••••••••" required />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Role Level</label>
                    <div className="flex gap-3">
                      <button type="button" onClick={() => setNewUserForm({...newUserForm, role: 'USER'})} className={`flex-1 py-4 rounded-2xl text-xs font-black uppercase transition-all ${newUserForm.role === 'USER' ? 'bg-indigo-600 text-white shadow-lg' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>USER</button>
                      <button type="button" onClick={() => setNewUserForm({...newUserForm, role: 'ADMIN'})} className={`flex-1 py-4 rounded-2xl text-xs font-black uppercase transition-all ${newUserForm.role === 'ADMIN' ? 'bg-slate-900 text-white shadow-lg' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>ADMIN</button>
                    </div>
                  </div>
                  <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-[1.5rem] font-black uppercase tracking-widest text-xs mt-4 hover:bg-indigo-500 transition-all shadow-xl active:scale-95">Simpan Data User</button>
                </form>
              </div>
            </div>
            <div className="col-span-12 lg:col-span-8">
               <div className="bg-white rounded-[3rem] border border-slate-200 shadow-sm overflow-hidden">
                 <table className="w-full text-left">
                   <thead className="bg-slate-50 border-b border-slate-100">
                     <tr className="text-[10px] uppercase font-black text-slate-400 tracking-widest"><th className="px-8 py-6">Profil Pengguna</th><th className="px-8 py-6 text-center">Hak Akses</th><th className="px-8 py-6 text-right">Aksi</th></tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100">
                     {userAccounts.map(u => (
                       <tr key={u.id} className="hover:bg-slate-50/50 transition-colors">
                         <td className="px-8 py-6">
                           <div className="font-black text-slate-900 text-sm">{u.fullName}</div>
                           <div className="text-[10px] text-slate-400 font-bold uppercase mt-1">ID: {u.username}</div>
                         </td>
                         <td className="px-8 py-6 text-center"><span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${u.role === 'ADMIN' ? 'bg-slate-900 text-white border-slate-900' : 'bg-indigo-50 text-indigo-700 border-indigo-100'}`}>{u.role}</span></td>
                         <td className="px-8 py-6 text-right"><button onClick={() => {
                           if (u.username === 'admin') return alert('Admin utama tidak bisa dihapus demi keamanan sistem!');
                           if (window.confirm(`Hapus user ${u.username}?`)) setUserAccounts(p => p.filter(it => it.id !== u.id));
                         }} className="p-3 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all"><Trash2 className="w-4.5 h-4.5" /></button></td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
            </div>
          </div>
        )}

        {view === 'logs' && isAdmin && (
          <div className="bg-white rounded-[3rem] border border-slate-200 shadow-sm overflow-hidden animate-in slide-in-from-bottom-4">
            <div className="p-8 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-900 flex items-center gap-3"><ScrollText className="w-6 h-6 text-indigo-600" /> Log Jejak Aktivitas</h3>
              <button onClick={() => setLogs([])} className="text-[10px] font-black text-red-500 uppercase px-4 py-2 hover:bg-red-50 rounded-xl transition-all">Kosongkan Riwayat Log</button>
            </div>
            <div className="max-h-[600px] overflow-auto custom-scrollbar">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-100 sticky top-0">
                  <tr className="text-[10px] uppercase font-black text-slate-400 tracking-widest"><th className="px-8 py-5">Waktu Kejadian</th><th className="px-8 py-5">Pengguna</th><th className="px-8 py-5">Aksi</th><th className="px-8 py-5">Detail Keterangan</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-8 py-5 text-[11px] font-bold text-slate-500 whitespace-nowrap">{log.timestamp}</td>
                      <td className="px-8 py-5 text-[11px] font-black text-slate-900">{log.user}</td>
                      <td className="px-8 py-5"><span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-[10px] font-black uppercase border border-indigo-100">{log.action}</span></td>
                      <td className="px-8 py-5 text-[11px] font-medium text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr><td colSpan={4} className="px-8 py-20 text-center text-slate-400 font-bold italic">Belum ada jejak aktivitas yang tercatat.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {view === 'settings' && isAdmin && (
          <div className="max-w-3xl bg-white p-12 rounded-[4rem] border border-slate-200 shadow-sm animate-in slide-in-from-bottom-4">
             <h3 className="text-3xl font-black text-slate-900 mb-10 flex items-center gap-4"><Settings className="w-9 h-9 text-indigo-600" /> Pusat Pengaturan</h3>
             
             <div className="space-y-10">
               <div className="p-8 bg-slate-50 rounded-[3rem] border border-slate-100">
                 <div className="flex items-center justify-between mb-8">
                   <div>
                     <h4 className="text-lg font-black text-slate-900 flex items-center gap-3"><Cloud className="w-6 h-6 text-indigo-600" /> Integrasi Cloud</h4>
                     <p className="text-xs text-slate-500 font-medium mt-1">Sinkronisasi data antar user via Google Drive.</p>
                   </div>
                   <div className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${gdrive.isConnected ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-600'}`}>
                     {gdrive.isConnected ? 'CONNECTED' : 'OFFLINE'}
                   </div>
                 </div>

                 {!gdrive.isConnected ? (
                   <button onClick={connectGDrive} className="w-full flex items-center justify-center gap-3 py-5 bg-white border-2 border-slate-200 rounded-[1.5rem] hover:border-indigo-500 hover:text-indigo-600 transition-all group active:scale-95">
                     <img src="https://www.google.com/favicon.ico" className="w-5 h-5 group-hover:scale-110 transition-transform" alt="google" />
                     <span className="text-sm font-black uppercase tracking-widest">Hubungkan Google Drive</span>
                   </button>
                 ) : (
                   <div className="space-y-6">
                     <div className="p-6 bg-white rounded-3xl border border-slate-200 flex items-center justify-between">
                       <div className="flex items-center gap-5">
                         {gdrive.userPicture && <img src={gdrive.userPicture} className="w-14 h-14 rounded-full border-4 border-slate-100 shadow-sm" alt="profile" />}
                         <div>
                           <div className="text-lg font-black text-slate-900 leading-tight">{gdrive.userName}</div>
                           <div className="text-xs text-slate-500 font-bold">{gdrive.userEmail}</div>
                         </div>
                       </div>
                       <button onClick={disconnectGDrive} className="px-5 py-2.5 bg-red-50 text-red-600 rounded-xl text-[10px] font-black uppercase hover:bg-red-600 hover:text-white transition-all">Putuskan</button>
                     </div>
                   </div>
                 )}
               </div>

               <div className="p-8 border-2 border-red-50/50 rounded-[3rem]">
                 <h4 className="text-xs font-black text-red-500 uppercase tracking-[0.2em] mb-4">Bahaya: Pembersihan Data</h4>
                 <p className="text-[11px] text-slate-500 mb-6">Penghapusan ini hanya berdampak pada perangkat lokal Anda. Data di cloud tetap aman.</p>
                 <button onClick={() => { if(window.confirm("Hapus seluruh data lokal? Tindakan ini permanen.")) { setRecords([]); setHistory([]); addLog('Hard Reset', 'User mengosongkan riwayat lokal.'); }}} className="px-8 py-4 border-2 border-red-100 text-red-500 rounded-2xl text-[11px] font-black uppercase tracking-widest hover:bg-red-500 hover:text-white transition-all shadow-sm active:scale-95">Reset Seluruh Database Lokal</button>
               </div>
             </div>
          </div>
        )}
      </main>

      {/* DETAIL MODAL (RECORDS VIEW) */}
      {selectedNip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-[3.5rem] shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95">
            <div className="p-10 border-b border-slate-100 flex items-center justify-between bg-white">
              <div className="flex items-center gap-6">
                <div className="p-5 bg-indigo-50 rounded-[1.5rem]"><Users className="w-10 h-10 text-indigo-600" /></div>
                <div>
                  <h3 className="text-3xl font-black text-slate-900 tracking-tight leading-none">Log Detail Kehadiran</h3>
                  <div className="flex items-center gap-3 mt-3">
                    <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-black uppercase">{selectedNip}</span>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{records.find(r => r.nip === selectedNip)?.nama}</span>
                  </div>
                </div>
              </div>
              <button onClick={() => setSelectedNip(null)} className="p-4 text-slate-300 hover:text-slate-900 hover:bg-slate-100 rounded-2xl transition-all"><X className="w-8 h-8" /></button>
            </div>
            <div className="flex-1 overflow-auto custom-scrollbar p-10 bg-slate-50/30">
              <div className="bg-white border border-slate-200 rounded-[2.5rem] overflow-hidden shadow-sm">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                    <tr className="text-[10px] uppercase font-black text-slate-400 tracking-widest">
                      <th className="px-8 py-5">Tanggal</th>
                      <th className="px-8 py-5">Hari</th>
                      <th className="px-8 py-5">Jam Masuk</th>
                      <th className="px-8 py-5">Jam Keluar</th>
                      <th className="px-8 py-5 text-right">Kelayakan UM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.filter(r => r.nip === selectedNip).map((row, idx) => (
                      <tr key={idx} className={`hover:bg-indigo-50/5 transition-colors ${!row.is_eligible ? 'opacity-40' : ''}`}>
                        <td className="px-8 py-5 font-black text-sm text-slate-800">{row.tanggal}</td>
                        <td className="px-8 py-5 font-black text-[11px] uppercase text-slate-400">{row.hari}</td>
                        <td className="px-8 py-5 font-bold text-xs text-slate-600">{row.jam_masuk || '-'}</td>
                        <td className="px-8 py-5 font-bold text-xs text-slate-600">{row.jam_keluar || '-'}</td>
                        <td className="px-8 py-5 text-right">
                          <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${row.is_eligible ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                            {row.is_eligible ? 'LAYAK' : (row.keterangan || 'TIDAK')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      
      <footer className="fixed bottom-6 left-[300px] right-10 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center justify-between pointer-events-none z-0">
        <div>&copy; 2024 Direktorat Jenderal Kekayaan Intelektual</div>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5"><ShieldCheck className="w-3 h-3 text-indigo-500" /> Secure Environment</span>
          {gdrive.isConnected && <span className="flex items-center gap-1.5"><Wifi className="w-3 h-3 text-emerald-500" /> Cloud Sync Active</span>}
        </div>
      </footer>
    </div>
  );
};

export default App;
