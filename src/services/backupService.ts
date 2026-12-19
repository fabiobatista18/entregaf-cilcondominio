import {
  Apartamento,
  Bloco,
  Condominio,
  Entrega,
  Motorista,
  PushNotification,
  RegistroMotorista,
  User,
} from '../types';
import {
  getApartamentos,
  getBlocos,
  getCondominio,
  getEntregas,
  getMotoristas,
  getNotificacoes,
  getRegistrosMotoristas,
  getUsuarios,
} from './firebase';
import {
  isSupabaseConfigured,
  mapApartamentoToDb,
  mapBlocoToDb,
  mapCondominioToDb,
  mapEntregaToDb,
  mapMotoristaToDb,
  mapNotificacaoToDb,
  mapRegistroMotoristaToDb,
  supabase,
} from './supabase';

export interface BackupResumo {
  blocos: number;
  apartamentos: number;
  usuarios: number;
  entregas: number;
  notificacoes: number;
  motoristas: number;
  motoristasRegistros: number;
}

export interface BackupDadosBundle {
  condominio: Condominio | Record<string, any>;
  blocos: (Bloco | Record<string, any>)[];
  apartamentos: (Apartamento | Record<string, any>)[];
  usuarios: (User | Record<string, any>)[];
  entregas: (Entrega | Record<string, any>)[];
  notificacoes: (PushNotification | Record<string, any>)[];
  motoristas: (Motorista | Record<string, any>)[];
  motoristasRegistros: (RegistroMotorista | Record<string, any>)[];
}

export interface DailyBackupRecord {
  id: string;
  condominiumId: string;
  dataReferencia: string; // YYYY-MM-DD
  criadoEm: string;
  atualizadoEm: string;
  origem: 'AUTOMATICO' | 'MANUAL' | 'CRON';
  criadoPorNome?: string;
  resumo: BackupResumo;
  tamanhoBytes: number;
  hasCloudCopy: boolean;
  hasLocalCopy: boolean;
  cloudId?: string;
  dados?: BackupDadosBundle;
}

export interface BackupStatusMeta {
  condominiumId: string;
  lastBackupDate: string;
  lastBackupAt: string;
  lastOrigin: 'AUTOMATICO' | 'MANUAL' | 'CRON';
  cloudSynced: boolean;
  localSynced: boolean;
  resumo: BackupResumo;
}

const IDB_NAME = 'entregafacil_backups_db';
const IDB_VERSION = 1;
const IDB_STORE = 'daily_backups';
const MAX_LOCAL_DAYS = 30;
const STATUS_KEY_PREFIX = 'entrega_facil_backup_status_';
const MIN_AUTO_REFRESH_MS = 3 * 60 * 1000; // evita execuções repetidas em rajada

let inFlightBackupPromise: Promise<DailyBackupRecord | null> | null = null;
let lastAttemptAtMs = 0;

export function getTodayDateRef(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatBackupDateBr(dateRef: string): string {
  const parts = dateRef.split('-');
  if (parts.length !== 3) return dateRef;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function normalizeResumo(raw: any): BackupResumo {
  const r = raw || {};
  return {
    blocos: Number(r.blocos || 0),
    apartamentos: Number(r.apartamentos || 0),
    usuarios: Number(r.usuarios || 0),
    entregas: Number(r.entregas || 0),
    notificacoes: Number(r.notificacoes || 0),
    motoristas: Number(r.motoristas || 0),
    motoristasRegistros: Number(r.motoristasRegistros ?? r.motoristas_registros ?? 0),
  };
}

export function getLastBackupStatus(condominiumId: string): BackupStatusMeta | null {
  try {
    const raw = localStorage.getItem(`${STATUS_KEY_PREFIX}${condominiumId}`);
    return raw ? (JSON.parse(raw) as BackupStatusMeta) : null;
  } catch {
    return null;
  }
}

function saveLastBackupStatus(meta: BackupStatusMeta): void {
  try {
    localStorage.setItem(`${STATUS_KEY_PREFIX}${meta.condominiumId}`, JSON.stringify(meta));
    window.dispatchEvent(new CustomEvent('backup-updated', { detail: meta }));
  } catch {
    // ignore storage quota errors
  }
}

function openBackupDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          store.createIndex('condominiumId', 'condominiumId', { unique: false });
          store.createIndex('condoDate', ['condominiumId', 'dataReferencia'], { unique: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveLocalSnapshot(record: DailyBackupRecord): Promise<boolean> {
  const db = await openBackupDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(record);

      // Limpar snapshots locais mais antigos que MAX_LOCAL_DAYS para o condomínio
      const idx = store.index('condominiumId');
      const getAllReq = idx.getAll(record.condominiumId);
      getAllReq.onsuccess = () => {
        const items = (getAllReq.result as DailyBackupRecord[]) || [];
        items.sort((a, b) => b.dataReferencia.localeCompare(a.dataReferencia));
        if (items.length > MAX_LOCAL_DAYS) {
          for (const oldItem of items.slice(MAX_LOCAL_DAYS)) {
            store.delete(oldItem.id);
          }
        }
      };

      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function getLocalSnapshots(condominiumId: string): Promise<DailyBackupRecord[]> {
  const db = await openBackupDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const idx = store.index('condominiumId');
      const req = idx.getAll(condominiumId);
      req.onsuccess = () => {
        const rows = (req.result as DailyBackupRecord[]) || [];
        rows.sort((a, b) => b.dataReferencia.localeCompare(a.dataReferencia));
        db.close();
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

async function buildLiveSnapshotBundle(): Promise<{
  condominio: Condominio;
  dados: BackupDadosBundle;
  resumo: BackupResumo;
  tamanhoBytes: number;
}> {
  const [condominio, blocos, apartamentos, usuarios, entregas, notificacoes, motoristas, motoristasRegistros] =
    await Promise.all([
      getCondominio(),
      getBlocos(),
      getApartamentos(),
      getUsuarios(),
      getEntregas(),
      getNotificacoes(),
      getMotoristas(),
      getRegistrosMotoristas(),
    ]);

  const dados: BackupDadosBundle = {
    condominio,
    blocos,
    apartamentos,
    usuarios,
    entregas,
    notificacoes,
    motoristas,
    motoristasRegistros,
  };

  const resumo: BackupResumo = {
    blocos: blocos.length,
    apartamentos: apartamentos.length,
    usuarios: usuarios.length,
    entregas: entregas.length,
    notificacoes: notificacoes.length,
    motoristas: motoristas.length,
    motoristasRegistros: motoristasRegistros.length,
  };

  const serialized = JSON.stringify(dados);
  const tamanhoBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(serialized).length
      : serialized.length;

  return { condominio, dados, resumo, tamanhoBytes };
}

/**
 * Executa a rotina diária automática de backup:
 * 1) Registra/atualiza o snapshot diário diretamente no banco de dados (Supabase `backups_diarios` via RPC).
 * 2) Grava também uma cópia diária redundante no IndexedDB local (retenção de 30 dias).
 */
export async function ensureDailyBackup(
  currentUser: User | null,
  options: { force?: boolean; reason?: 'BOOT' | 'SCHEDULED' | 'DATA_SAVED' | 'MANUAL' } = {}
): Promise<DailyBackupRecord | null> {
  if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'PORTEIRO')) {
    return null;
  }

  const force = Boolean(options.force);
  const reason = options.reason || 'BOOT';
  const condoId = currentUser.condominiumId;
  const todayRef = getTodayDateRef();
  const nowMs = Date.now();

  if (!force) {
    const lastMeta = getLastBackupStatus(condoId);
    if (reason === 'BOOT' || reason === 'SCHEDULED') {
      if (
        lastMeta &&
        lastMeta.lastBackupDate === todayRef &&
        nowMs - new Date(lastMeta.lastBackupAt).getTime() < 30 * 60 * 1000
      ) {
        return null;
      }
    }
    if (nowMs - lastAttemptAtMs < MIN_AUTO_REFRESH_MS) {
      return null;
    }
  }

  if (inFlightBackupPromise) {
    return inFlightBackupPromise;
  }

  lastAttemptAtMs = nowMs;

  inFlightBackupPromise = (async () => {
    try {
      let cloudSynced = false;
      let cloudId: string | undefined;
      let cloudResumo: BackupResumo | null = null;
      let cloudBytes = 0;
      let cloudCriadoEm: string | undefined;
      let cloudAtualizadoEm: string | undefined;
      let origem: 'AUTOMATICO' | 'MANUAL' | 'CRON' = force && reason === 'MANUAL' ? 'MANUAL' : 'AUTOMATICO';

      // 1. Tenta executar o backup diário diretamente no banco de dados Supabase
      if (isSupabaseConfigured() && supabase) {
        try {
          const { data: rpcData, error: rpcErr } = await supabase.rpc(
            'executar_backup_diario_meu_condominio',
            {
              p_forcar: force,
              p_origem: origem,
            }
          );

          if (!rpcErr && rpcData) {
            cloudSynced = true;
            cloudId = rpcData.id;
            cloudResumo = normalizeResumo(rpcData.resumo);
            cloudBytes = Number(rpcData.tamanho_bytes || 0);
            cloudCriadoEm = rpcData.criado_em;
            cloudAtualizadoEm = rpcData.atualizado_em;
            if (rpcData.origem === 'MANUAL' || rpcData.origem === 'CRON') {
              origem = rpcData.origem;
            }
          }
        } catch {
          // Segue com backup local redundante caso a RPC ainda não exista no banco
        }
      }

      // 2. Gera e salva cópia local redundante no IndexedDB
      const live = await buildLiveSnapshotBundle();
      const nowIso = new Date().toISOString();
      const localId = `bkp_${condoId}_${todayRef.replace(/-/g, '')}`;

      const record: DailyBackupRecord = {
        id: localId,
        condominiumId: condoId,
        dataReferencia: todayRef,
        criadoEm: cloudCriadoEm || nowIso,
        atualizadoEm: cloudAtualizadoEm || nowIso,
        origem,
        criadoPorNome: currentUser.nome,
        resumo: cloudResumo || live.resumo,
        tamanhoBytes: Math.max(cloudBytes, live.tamanhoBytes),
        hasCloudCopy: cloudSynced,
        hasLocalCopy: true,
        cloudId,
        dados: live.dados,
      };

      const localSaved = await saveLocalSnapshot(record);

      saveLastBackupStatus({
        condominiumId: condoId,
        lastBackupDate: todayRef,
        lastBackupAt: nowIso,
        lastOrigin: origem,
        cloudSynced,
        localSynced: localSaved,
        resumo: record.resumo,
      });

      return { ...record, hasLocalCopy: localSaved };
    } catch (err) {
      console.warn('Aviso na rotina de backup diário:', err);
      return null;
    } finally {
      inFlightBackupPromise = null;
    }
  })();

  return inFlightBackupPromise;
}

export async function listDailyBackups(condominiumId: string): Promise<DailyBackupRecord[]> {
  const localList = await getLocalSnapshots(condominiumId);
  const byDate = new Map<string, DailyBackupRecord>();

  for (const item of localList) {
    byDate.set(item.dataReferencia, {
      ...item,
      hasLocalCopy: true,
    });
  }

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('backups_diarios')
        .select('id, condominium_id, data_referencia, criado_em, atualizado_em, origem, criado_por_nome, resumo, tamanho_bytes')
        .eq('condominium_id', condominiumId)
        .order('data_referencia', { ascending: false })
        .limit(90);

      if (!error && data) {
        for (const row of data) {
          const existing = byDate.get(row.data_referencia);
          byDate.set(row.data_referencia, {
            id: existing?.id || row.id,
            condominiumId: row.condominium_id,
            dataReferencia: row.data_referencia,
            criadoEm: row.criado_em,
            atualizadoEm: row.atualizado_em,
            origem: row.origem || 'AUTOMATICO',
            criadoPorNome: row.criado_por_nome || existing?.criadoPorNome,
            resumo: normalizeResumo(row.resumo),
            tamanhoBytes: Number(row.tamanho_bytes || existing?.tamanhoBytes || 0),
            hasCloudCopy: true,
            hasLocalCopy: Boolean(existing?.hasLocalCopy),
            cloudId: row.id,
            dados: existing?.dados,
          });
        }
      }
    } catch {
      // Se backups_diarios ainda não existir no Supabase, retorna apenas os locais
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    b.dataReferencia.localeCompare(a.dataReferencia)
  );
}

async function loadCloudBackupDados(cloudId: string, condominiumId: string): Promise<BackupDadosBundle | null> {
  if (!isSupabaseConfigured() || !supabase) return null;
  const { data, error } = await supabase
    .from('backups_diarios')
    .select('dados')
    .eq('id', cloudId)
    .eq('condominium_id', condominiumId)
    .single();
  if (error || !data?.dados) return null;
  const d = data.dados as Record<string, any>;
  return {
    condominio: d.condominio,
    blocos: d.blocos || [],
    apartamentos: d.apartamentos || [],
    usuarios: d.usuarios || [],
    entregas: d.entregas || [],
    notificacoes: d.notificacoes || [],
    motoristas: d.motoristas || [],
    motoristasRegistros: d.motoristas_registros || d.motoristasRegistros || [],
  };
}

export async function downloadDailyBackupJson(record: DailyBackupRecord, condoCodigo?: string): Promise<void> {
  let dados = record.dados;
  if (!dados && record.cloudId) {
    dados = (await loadCloudBackupDados(record.cloudId, record.condominiumId)) || undefined;
  }
  if (!dados) {
    const locals = await getLocalSnapshots(record.condominiumId);
    dados = locals.find((l) => l.dataReferencia === record.dataReferencia)?.dados;
  }
  if (!dados) {
    throw new Error('Conteúdo completo deste backup não está disponível para download.');
  }

  const exportPayload = {
    versao: 1,
    aplicativo: 'Entrega Fácil Condomínio',
    condominiumId: record.condominiumId,
    dataReferencia: record.dataReferencia,
    geradoEm: record.atualizadoEm || record.criadoEm,
    origem: record.origem,
    resumo: record.resumo,
    dados,
  };

  const jsonStr = JSON.stringify(exportPayload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = (condoCodigo || record.condominiumId).replace(/[^a-zA-Z0-9_-]/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup-entregafacil-${slug}-${record.dataReferencia}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function restoreDailyBackup(
  record: DailyBackupRecord,
  currentUser: User
): Promise<{ restoredDate: string }> {
  if (currentUser.role !== 'ADMIN') {
    throw new Error('Apenas o síndico pode restaurar backups do condomínio.');
  }

  // 1. Se existir cópia na nuvem, usa a transação SQL segura no banco
  let cloudRestoreError: string | null = null;
  if (isSupabaseConfigured() && supabase && record.cloudId) {
    const { data, error } = await supabase.rpc('restaurar_backup_condominio', {
      p_backup_id: record.cloudId,
    });
    if (!error && data?.restored) {
      window.dispatchEvent(new Event('storage-updated'));
      window.dispatchEvent(new Event('condominio-updated'));
      return { restoredDate: record.dataReferencia };
    }
    if (error) {
      cloudRestoreError = error.message || 'Falha ao restaurar backup na nuvem.';
    }
  }

  // 2. Fallback: restaura a partir do payload local (ou arquivo JSON)
  let dados = record.dados;
  if (!dados) {
    const locals = await getLocalSnapshots(record.condominiumId);
    dados = locals.find((l) => l.dataReferencia === record.dataReferencia)?.dados;
  }
  if (!dados) {
    throw new Error(cloudRestoreError || 'Dados do backup não encontrados para restauração.');
  }

  await restoreDadosPayload(dados, currentUser.condominiumId);
  return { restoredDate: record.dataReferencia };
}

export async function restoreFromBackupJsonFile(
  file: File,
  currentUser: User
): Promise<{ restoredDate: string }> {
  if (currentUser.role !== 'ADMIN') {
    throw new Error('Apenas o síndico pode restaurar backups.');
  }

  const text = await file.text();
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('O arquivo selecionado não é um JSON de backup válido.');
  }

  const dados: BackupDadosBundle | undefined = parsed?.dados || (parsed?.condominio ? parsed : undefined);
  if (!dados || !dados.condominio) {
    throw new Error('Estrutura de backup inválida ou incompleta.');
  }

  const fileCondoId = parsed.condominiumId || dados.condominio?.id;
  if (fileCondoId && fileCondoId !== currentUser.condominiumId) {
    throw new Error('Este arquivo pertence a outro condomínio e não pode ser restaurado aqui.');
  }

  await restoreDadosPayload(dados, currentUser.condominiumId);
  return { restoredDate: parsed.dataReferencia || getTodayDateRef() };
}

async function restoreDadosPayload(dados: BackupDadosBundle, condoId: string): Promise<void> {
  // Atualiza cache local para resposta imediata e modo offline
  const mergeLocalKey = (key: string, items: any[]) => {
    try {
      const existingRaw = localStorage.getItem(key);
      const existing = existingRaw ? (JSON.parse(existingRaw) as any[]) : [];
      const others = Array.isArray(existing)
        ? existing.filter((i) => i.condominiumId !== condoId)
        : [];
      localStorage.setItem(key, JSON.stringify([...items, ...others]));
    } catch {
      // ignore
    }
  };

  if (dados.condominio && (dados.condominio as Condominio).nome) {
    const c = dados.condominio as Condominio;
    if (!c.criadoEm && (c as any).criado_em) {
      // Se veio em snake_case do SQL, pula overwrite local e sincroniza direto no Supabase abaixo
    } else {
      localStorage.setItem('entrega_facil_condominio', JSON.stringify(c));
    }
  }

  const isCamelList = (arr: any[]) =>
    arr.length === 0 || 'condominiumId' in arr[0];

  if (Array.isArray(dados.blocos) && isCamelList(dados.blocos)) {
    mergeLocalKey('entrega_facil_blocos', dados.blocos);
  }
  if (Array.isArray(dados.apartamentos) && isCamelList(dados.apartamentos)) {
    mergeLocalKey('entrega_facil_apartamentos', dados.apartamentos);
  }
  if (Array.isArray(dados.entregas) && isCamelList(dados.entregas)) {
    mergeLocalKey('entrega_facil_entregas', dados.entregas);
  }
  if (Array.isArray(dados.notificacoes) && isCamelList(dados.notificacoes)) {
    mergeLocalKey('entrega_facil_notificacoes', dados.notificacoes);
  }
  if (Array.isArray(dados.motoristas) && isCamelList(dados.motoristas)) {
    mergeLocalKey('entrega_facil_motoristas', dados.motoristas);
  }
  if (Array.isArray(dados.motoristasRegistros) && isCamelList(dados.motoristasRegistros)) {
    mergeLocalKey('entrega_facil_motoristas_registros', dados.motoristasRegistros);
  }

  // Se Supabase estiver configurado, sincroniza os registros restaurados no banco
  if (isSupabaseConfigured() && supabase) {
    if (dados.condominio) {
      const row = 'condominium_id' in dados.condominio || 'possui_blocos' in dados.condominio
        ? dados.condominio
        : mapCondominioToDb(dados.condominio as Condominio);
      await supabase.from('condominios').upsert({ ...row, id: condoId }, { onConflict: 'id' });
    }
    if (Array.isArray(dados.blocos) && dados.blocos.length > 0) {
      const rows = dados.blocos.map((b: any) =>
        'condominium_id' in b ? b : mapBlocoToDb(b)
      ).filter((b: any) => b.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('blocos').upsert(rows, { onConflict: 'id' });
    }
    if (Array.isArray(dados.apartamentos) && dados.apartamentos.length > 0) {
      const rows = dados.apartamentos.map((a: any) =>
        'condominium_id' in a ? a : mapApartamentoToDb(a)
      ).filter((a: any) => a.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('apartamentos').upsert(rows, { onConflict: 'id' });
    }
    if (Array.isArray(dados.entregas) && dados.entregas.length > 0) {
      const rows = dados.entregas.map((e: any) =>
        'condominium_id' in e ? e : mapEntregaToDb(e)
      ).filter((e: any) => e.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('entregas').upsert(rows, { onConflict: 'id' });
    }
    if (Array.isArray(dados.notificacoes) && dados.notificacoes.length > 0) {
      const rows = dados.notificacoes.map((n: any) =>
        'condominium_id' in n ? n : mapNotificacaoToDb(n)
      ).filter((n: any) => n.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('notificacoes').upsert(rows, { onConflict: 'id' });
    }
    if (Array.isArray(dados.motoristas) && dados.motoristas.length > 0) {
      const rows = dados.motoristas.map((m: any) =>
        'condominium_id' in m ? m : mapMotoristaToDb(m)
      ).filter((m: any) => m.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('motoristas').upsert(rows, { onConflict: 'id' });
    }
    if (Array.isArray(dados.motoristasRegistros) && dados.motoristasRegistros.length > 0) {
      const rows = dados.motoristasRegistros.map((r: any) =>
        'condominium_id' in r ? r : mapRegistroMotoristaToDb(r)
      ).filter((r: any) => r.condominium_id === condoId);
      if (rows.length > 0) await supabase.from('motoristas_registros').upsert(rows, { onConflict: 'id' });
    }
  }

  window.dispatchEvent(new Event('storage-updated'));
  window.dispatchEvent(new Event('condominio-updated'));
}
