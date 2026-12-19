import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import {
  User,
  UserRole,
  Condominio,
  Bloco,
  Apartamento,
  Entrega,
  PushNotification,
  Motorista,
  RegistroMotorista,
} from '../types';
import {
  supabase,
  getEphemeralSupabaseClient,
  isSupabaseConfigured,
  mapCondominioFromDb,
  mapCondominioToDb,
  mapBlocoFromDb,
  mapBlocoToDb,
  mapApartamentoFromDb,
  mapApartamentoToDb,
  mapUsuarioFromDb,
  mapUsuarioToDb,
  mapEntregaFromDb,
  mapEntregaToDb,
  mapNotificacaoFromDb,
  mapNotificacaoToDb,
  mapMotoristaFromDb,
  mapMotoristaToDb,
  mapRegistroMotoristaFromDb,
  mapRegistroMotoristaToDb,
} from './supabase';
import { recordLocalAuditLog } from './superAdminService';

export { isSupabaseConfigured };

// Detect environment variables for Firebase
const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || '',
};

export const isFirebaseConfigured = (): boolean => {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.apiKey !== 'sua-api-key-aqui' &&
      firebaseConfig.projectId &&
      firebaseConfig.projectId !== 'seu-projeto'
  );
};

let firebaseApp = null;
let dbInstance = null;
let authInstance = null;
let storageInstance = null;

if (isFirebaseConfigured()) {
  try {
    firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    dbInstance = getFirestore(firebaseApp);
    authInstance = getAuth(firebaseApp);
    storageInstance = getStorage(firebaseApp);
  } catch (err) {
    console.warn('Aviso ao inicializar Firebase nativo, operando com persistência integrada:', err);
  }
}

export const db = dbInstance;
export const auth = authInstance;
export const storage = storageInstance;

// ============================================================================
// CHAVES DE CACHE LOCAL & CONTEXTO MULTI-CONDOMÍNIO
// ============================================================================

const STORAGE_KEY_CONDO = 'entrega_facil_condominio';
const STORAGE_KEY_CONDOS_LIST = 'entrega_facil_condominios_list';
const STORAGE_KEY_ACTIVE_CONDO_ID = 'entrega_facil_active_condo_id';
const STORAGE_KEY_BLOCOS = 'entrega_facil_blocos';
const STORAGE_KEY_APTOS = 'entrega_facil_apartamentos';
const STORAGE_KEY_USERS = 'entrega_facil_usuarios';
const STORAGE_KEY_DELIVERIES = 'entrega_facil_entregas';
const STORAGE_KEY_NOTIFS = 'entrega_facil_notificacoes';
const STORAGE_KEY_CURRENT_USER = 'entrega_facil_current_user';
const STORAGE_KEY_SESSION_REVOKED_MSG = 'entrega_facil_session_revoked_msg';
const STORAGE_KEY_MOTORISTAS = 'entrega_facil_motoristas';
const STORAGE_KEY_MOTORISTAS_REGISTROS = 'entrega_facil_motoristas_registros';

export function setSessionRevokedNotice(message: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_SESSION_REVOKED_MSG, message);
  } catch {
    // ignore
  }
}

export function consumeSessionRevokedNotice(): string | null {
  try {
    const msg = localStorage.getItem(STORAGE_KEY_SESSION_REVOKED_MSG);
    if (msg) {
      localStorage.removeItem(STORAGE_KEY_SESSION_REVOKED_MSG);
    }
    return msg;
  } catch {
    return null;
  }
}

const DEFAULT_CONDO_ID = 'condo_jardim_01';

const INITIAL_CONDO: Condominio = {
  id: DEFAULT_CONDO_ID,
  nome: 'Condomínio Residencial Jardim',
  endereco: 'Av. das Palmeiras, 1420 - Jardim das Flores',
  possuiBlocos: true,
  notifyMode: 'TODOS',
  criadoEm: '2026-01-15',
  logoUrl: '',
  codigoAcesso: 'JARDIM01',
  plano: 'PRO',
  ativo: true,
};

const INITIAL_BLOCOS: Bloco[] = [
  { id: 'bloco_a', condominiumId: DEFAULT_CONDO_ID, nome: 'Bloco A' },
  { id: 'bloco_b', condominiumId: DEFAULT_CONDO_ID, nome: 'Bloco B' },
];

const INITIAL_APTOS: Apartamento[] = [
  { id: 'apto_101', condominiumId: DEFAULT_CONDO_ID, blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '101', andar: '1º Andar' },
  { id: 'apto_102', condominiumId: DEFAULT_CONDO_ID, blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '102', andar: '1º Andar' },
  { id: 'apto_103', condominiumId: DEFAULT_CONDO_ID, blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '103', andar: '1º Andar' },
  { id: 'apto_201', condominiumId: DEFAULT_CONDO_ID, blocoId: 'bloco_b', blocoNome: 'Bloco B', numero: '201', andar: '2º Andar' },
  { id: 'apto_202', condominiumId: DEFAULT_CONDO_ID, blocoId: 'bloco_b', blocoNome: 'Bloco B', numero: '202', andar: '2º Andar' },
];

const INITIAL_USERS: User[] = [
  {
    id: 'user_admin',
    nome: 'Roberto Síndico',
    email: 'admin@condominio.com',
    telefone: '(11) 98765-4321',
    role: 'ADMIN',
    condominiumId: DEFAULT_CONDO_ID,
    status: 'ATIVO',
    criadoEm: '2026-01-15',
  },
  {
    id: 'user_porteiro_carlos',
    nome: 'Carlos Porteiro',
    email: 'porteiro@condominio.com',
    telefone: '(11) 97777-8888',
    role: 'PORTEIRO',
    condominiumId: DEFAULT_CONDO_ID,
    status: 'ATIVO',
    criadoEm: '2026-01-20',
  },
  {
    id: 'user_morador_joao',
    nome: 'João da Silva',
    email: 'joao@email.com',
    telefone: '(11) 99123-4567',
    role: 'MORADOR',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_a',
    apartamentoId: 'apto_102',
    status: 'ATIVO',
    isPrincipal: true,
    fcmTokens: ['token_device_joao_pixel8'],
    criadoEm: '2026-02-01',
  },
  {
    id: 'user_morador_maria',
    nome: 'Maria Santos',
    email: 'maria@email.com',
    telefone: '(11) 99456-7890',
    role: 'MORADOR',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_a',
    apartamentoId: 'apto_101',
    status: 'ATIVO',
    isPrincipal: true,
    fcmTokens: ['token_device_maria_iphone15'],
    criadoEm: '2026-02-05',
  },
  {
    id: 'user_morador_pedro',
    nome: 'Pedro Oliveira',
    email: 'pedro@email.com',
    telefone: '(11) 99321-7654',
    role: 'MORADOR',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_b',
    apartamentoId: 'apto_201',
    status: 'ATIVO',
    isPrincipal: true,
    fcmTokens: ['token_device_pedro_galaxy'],
    criadoEm: '2026-02-10',
  },
];

const INITIAL_DELIVERIES: Entrega[] = [
  {
    id: 'ent_001',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_a',
    blocoNome: 'Bloco A',
    apartamentoId: 'apto_102',
    apartamentoNumero: '102',
    moradorIds: ['user_morador_joao'],
    moradorNomes: ['João da Silva'],
    moradorPrincipalNome: 'João da Silva',
    registradoPorId: 'user_porteiro_carlos',
    registradoPorNome: 'Carlos Porteiro',
    tipoEntrega: 'Mercado Livre',
    empresaEntrega: 'Mercado Livre',
    fotoUrl: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&auto=format&fit=crop&q=80',
    dataChegada: '02/09/2026',
    horaChegada: '14:35',
    timestampChegada: Date.now() - 45 * 60 * 1000,
    status: 'AGUARDANDO_RETIRADA',
  },
  {
    id: 'ent_002',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_a',
    blocoNome: 'Bloco A',
    apartamentoId: 'apto_101',
    apartamentoNumero: '101',
    moradorIds: ['user_morador_maria'],
    moradorNomes: ['Maria Santos'],
    moradorPrincipalNome: 'Maria Santos',
    registradoPorId: 'user_porteiro_carlos',
    registradoPorNome: 'Carlos Porteiro',
    tipoEntrega: 'Shopee',
    empresaEntrega: 'Shopee',
    fotoUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop&q=80',
    dataChegada: '02/09/2026',
    horaChegada: '11:15',
    timestampChegada: Date.now() - 4 * 60 * 60 * 1000,
    status: 'RETIRADA',
    dataRetirada: '02/09/2026',
    horaRetirada: '13:20',
    timestampRetirada: Date.now() - 2 * 60 * 60 * 1000,
    retiradoPorId: 'user_morador_maria',
    retiradoPorNome: 'Maria Santos',
  },
  {
    id: 'ent_003',
    condominiumId: DEFAULT_CONDO_ID,
    blocoId: 'bloco_b',
    blocoNome: 'Bloco B',
    apartamentoId: 'apto_201',
    apartamentoNumero: '201',
    moradorIds: ['user_morador_pedro'],
    moradorNomes: ['Pedro Oliveira'],
    moradorPrincipalNome: 'Pedro Oliveira',
    registradoPorId: 'user_porteiro_carlos',
    registradoPorNome: 'Carlos Porteiro',
    tipoEntrega: 'Amazon',
    empresaEntrega: 'Amazon',
    fotoUrl: 'https://images.unsplash.com/photo-1512909006721-3d6018887383?w=800&auto=format&fit=crop&q=80',
    dataChegada: '01/09/2026',
    horaChegada: '16:50',
    timestampChegada: Date.now() - 24 * 60 * 60 * 1000,
    status: 'AGUARDANDO_RETIRADA',
  },
];

// Helper to get local data safely
function getLocal<T>(key: string, defaultVal: T): T {
  try {
    const item = localStorage.getItem(key);
    if (!item) {
      localStorage.setItem(key, JSON.stringify(defaultVal));
      return defaultVal;
    }
    return JSON.parse(item) as T;
  } catch {
    return defaultVal;
  }
}

function setLocal<T>(key: string, val: T, notify = false): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    if (notify) {
      window.dispatchEvent(new Event('storage-updated'));
    }
  } catch (err) {
    console.warn('Tentando recuperar espaço para salvar:', err);
    try {
      const deliveriesRaw = localStorage.getItem(STORAGE_KEY_DELIVERIES);
      if (deliveriesRaw) {
        const dels = JSON.parse(deliveriesRaw);
        if (Array.isArray(dels) && dels.length > 3) {
          const cleaned = dels.map((d: any, idx: number) => {
            if (idx > 2 && d.fotoUrl && d.fotoUrl.startsWith('data:')) {
              return { ...d, fotoUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=400&auto=format&fit=crop&q=60' };
            }
            return d;
          });
          localStorage.setItem(STORAGE_KEY_DELIVERIES, JSON.stringify(cleaned));
        }
      }
      localStorage.setItem(key, JSON.stringify(val));
      if (notify) {
        window.dispatchEvent(new Event('storage-updated'));
      }
    } catch (innerErr) {
      console.error('Erro crítico ao salvar no localStorage:', innerErr);
    }
  }
}

// Preserva dados locais de outros condomínios ao atualizar o cache do condomínio ativo
function setLocalForCondo<T extends { condominiumId: string }>(
  key: string,
  defaultVal: T[],
  condoId: string,
  condoItems: T[],
  notify = false
): void {
  const all = getLocal<T[]>(key, defaultVal);
  const others = all.filter((item) => item.condominiumId !== condoId);
  setLocal(key, [...condoItems, ...others], notify);
}

function saveCondoInCache(condo: Condominio, notify = false): void {
  setLocal(STORAGE_KEY_CONDO, condo, false);
  localStorage.setItem(STORAGE_KEY_ACTIVE_CONDO_ID, condo.id);
  const list = getLocal<Condominio[]>(STORAGE_KEY_CONDOS_LIST, [INITIAL_CONDO]);
  const idx = list.findIndex((c) => c.id === condo.id);
  if (idx >= 0) {
    list[idx] = condo;
  } else {
    list.push(condo);
  }
  setLocal(STORAGE_KEY_CONDOS_LIST, list, notify);
}

export function getActiveCondominiumId(): string {
  const user = getCurrentUser();
  if (user?.condominiumId) return user.condominiumId;
  try {
    const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_CONDO_ID);
    if (saved) return saved;
  } catch {
    // ignore
  }
  return DEFAULT_CONDO_ID;
}

export function setActiveCondominiumId(condoId: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_ACTIVE_CONDO_ID, condoId);
  } catch {
    // ignore
  }
}

// Push notification listeners system
type PushListener = (notif: PushNotification) => void;
const pushListeners: PushListener[] = [];

export const onPushNotificationReceived = (cb: PushListener) => {
  pushListeners.push(cb);
  return () => {
    const index = pushListeners.indexOf(cb);
    if (index !== -1) pushListeners.splice(index, 1);
  };
};

export function triggerPushEvent(notif: PushNotification) {
  pushListeners.forEach((fn) => fn(notif));
}

export async function salvarNotificacaoPush(notif: PushNotification, emitToast = true): Promise<void> {
  const notifs = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []);
  const existsIdx = notifs.findIndex((n) => n.id === notif.id);
  if (existsIdx >= 0) {
    notifs[existsIdx] = notif;
  } else {
    notifs.unshift(notif);
  }
  setLocal(STORAGE_KEY_NOTIFS, notifs, true);

  if (isSupabaseConfigured() && supabase) {
    try {
      await supabase.from('notificacoes').upsert(mapNotificacaoToDb(notif), { onConflict: 'id' });
    } catch (err) {
      console.warn('Aviso ao salvar notificação no Supabase:', err);
    }
  }

  if (emitToast) {
    triggerPushEvent(notif);
  }
}

// Image compression helper
export async function compressImageBase64(base64DataUrl: string, maxWidth = 900, quality = 0.75): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = img;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } else {
        resolve(base64DataUrl);
      }
    };
    img.onerror = () => resolve(base64DataUrl);
    img.src = base64DataUrl;
  });
}

function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada e clique no link de confirmação antes de entrar.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'Já existe uma conta cadastrada com este e-mail.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (lower.includes('rate limit')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  return msg;
}

function generateCodigoAcesso(nomeCondo: string): string {
  const base = nomeCondo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const prefix = base.length >= 3 ? base : 'CONDO';
  const suffix = Math.floor(10 + Math.random() * 90);
  return `${prefix}${suffix}`;
}

// ============================================================================
// API PÚBLICA DE DESCOBERTA MULTI-CONDOMÍNIO (TELA DE LOGIN / CADASTRO)
// ============================================================================

export async function getCondominiosPublicos(): Promise<Condominio[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('listar_condominios_publicos');
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapCondominioFromDb);
        if (mapped.length > 0) {
          setLocal(STORAGE_KEY_CONDOS_LIST, mapped);
          return mapped;
        }
      }
    } catch (err) {
      console.warn('Erro ao listar condomínios públicos no Supabase:', err);
    }
  }
  return getLocal<Condominio[]>(STORAGE_KEY_CONDOS_LIST, [INITIAL_CONDO]);
}

export async function buscarCondominioPorCodigo(codigo: string): Promise<Condominio | null> {
  const clean = codigo.trim();
  if (!clean) return null;

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('buscar_condominio_por_codigo', { p_codigo: clean });
      if (!error && Array.isArray(data) && data.length > 0) {
        const condo = mapCondominioFromDb(data[0]);
        saveCondoInCache(condo);
        window.dispatchEvent(new CustomEvent('condominio-updated', { detail: condo }));
        return condo;
      }
    } catch (err) {
      console.warn('Erro ao buscar condomínio por código no Supabase:', err);
    }
  }

  const localList = getLocal<Condominio[]>(STORAGE_KEY_CONDOS_LIST, [INITIAL_CONDO]);
  const found = localList.find(
    (c) =>
      c.id === clean ||
      (c.codigoAcesso && c.codigoAcesso.toUpperCase() === clean.toUpperCase())
  );
  if (found) {
    saveCondoInCache(found);
    window.dispatchEvent(new CustomEvent('condominio-updated', { detail: found }));
    return found;
  }
  return null;
}

export async function getEstruturaCondominioPublica(
  condominiumId: string
): Promise<{ blocos: Bloco[]; apartamentos: Apartamento[] }> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('listar_estrutura_condominio', {
        p_condominium_id: condominiumId,
      });
      if (!error && data) {
        const blocos = Array.isArray(data.blocos) ? data.blocos.map(mapBlocoFromDb) : [];
        const apartamentos = Array.isArray(data.apartamentos)
          ? data.apartamentos.map(mapApartamentoFromDb)
          : [];
        return { blocos, apartamentos };
      }
    } catch (err) {
      console.warn('Erro ao buscar estrutura do condomínio:', err);
    }
  }

  const allBlocos = getLocal<Bloco[]>(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS);
  const allAptos = getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS);
  return {
    blocos: allBlocos.filter((b) => b.condominiumId === condominiumId),
    apartamentos: allAptos.filter((a) => a.condominiumId === condominiumId),
  };
}

// ============================================================================
// API DE CONDOMÍNIO E ESTRUTURA (ISOLADA POR TENANT)
// ============================================================================

export async function getCondominio(): Promise<Condominio> {
  const activeId = getActiveCondominiumId();
  const list = getLocal<Condominio[]>(STORAGE_KEY_CONDOS_LIST, [INITIAL_CONDO]);
  const localMatch = list.find((c) => c.id === activeId);
  const local = localMatch || getLocal<Condominio>(STORAGE_KEY_CONDO, INITIAL_CONDO);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        const { data, error } = await supabase
          .from('condominios')
          .select('*')
          .eq('id', activeId)
          .maybeSingle();

        if (!error && data) {
          const remote = mapCondominioFromDb(data);
          saveCondoInCache(remote);
          return remote;
        }
      } else {
        const { data, error } = await supabase.rpc('buscar_condominio_por_codigo', {
          p_codigo: activeId,
        });
        if (!error && Array.isArray(data) && data.length > 0) {
          const remote = mapCondominioFromDb(data[0]);
          saveCondoInCache(remote);
          return remote;
        }
      }
    } catch (err) {
      console.warn('Erro ao buscar condomínio no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const docSnap = await getDoc(doc(db, 'condominio', activeId));
      if (docSnap.exists()) {
        const remote = docSnap.data() as Condominio;
        saveCondoInCache(remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar condomínio no Firestore:', err);
    }
  }
  return local;
}

export async function updateCondominio(data: Partial<Condominio>): Promise<Condominio> {
  const current = await getCondominio();
  const updated: Condominio = {
    ...current,
    ...data,
    nome: data.nome !== undefined ? data.nome : current.nome,
    endereco: data.endereco !== undefined ? data.endereco : current.endereco,
    logoUrl: data.logoUrl !== undefined ? data.logoUrl : current.logoUrl,
    codigoAcesso:
      data.codigoAcesso !== undefined
        ? data.codigoAcesso.toUpperCase()
        : current.codigoAcesso || generateCodigoAcesso(data.nome || current.nome),
  };
  saveCondoInCache(updated);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('condominios')
        .update(mapCondominioToDb(updated))
        .eq('id', updated.id);
      if (error) console.warn('Erro ao atualizar condomínio no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao atualizar condomínio no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'condominio', updated.id), updated, { merge: true });
    } catch (err) {
      console.warn('Erro ao atualizar condomínio no Firestore:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: updated.id,
    condominioNome: updated.nome,
    acao: 'ATUALIZOU_CONDOMINIO',
    entidade: 'CONDOMINIO',
    detalhes: `Dados/configurações do condomínio "${updated.nome}" atualizados (código ${updated.codigoAcesso || '-'}).`,
  });

  window.dispatchEvent(new CustomEvent('condominio-updated', { detail: updated }));
  return updated;
}

export async function getBlocos(): Promise<Bloco[]> {
  const condoId = getActiveCondominiumId();
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        const { data, error } = await supabase
          .from('blocos')
          .select('*')
          .eq('condominium_id', condoId)
          .order('nome', { ascending: true });

        if (!error && data) {
          const mapped = data.map(mapBlocoFromDb);
          setLocalForCondo(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS, condoId, mapped);
          return mapped;
        }
      } else {
        const { blocos } = await getEstruturaCondominioPublica(condoId);
        return blocos;
      }
    } catch (err) {
      console.warn('Erro ao buscar blocos no Supabase:', err);
    }
  }
  return getLocal<Bloco[]>(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS).filter(
    (b) => b.condominiumId === condoId
  );
}

export async function addBloco(nome: string, targetCondoId?: string): Promise<Bloco> {
  const condoId = targetCondoId || getActiveCondominiumId();
  const blocos = getLocal<Bloco[]>(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS).filter(
    (b) => b.condominiumId === condoId
  );
  const novo: Bloco = {
    id: `bloco_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    condominiumId: condoId,
    nome: nome.trim(),
  };
  blocos.push(novo);
  setLocalForCondo(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS, condoId, blocos);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('blocos').upsert(mapBlocoToDb(novo), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar bloco no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar bloco no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'CRIOU_BLOCO',
    entidade: 'BLOCO',
    detalhes: `Bloco "${novo.nome}" criado na estrutura do condomínio.`,
  });

  return novo;
}

export async function deleteBloco(id: string): Promise<void> {
  const condoId = getActiveCondominiumId();
  const blocos = getLocal<Bloco[]>(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS).filter(
    (b) => b.condominiumId === condoId
  );
  const removedBloco = blocos.find((b) => b.id === id);
  setLocalForCondo(
    STORAGE_KEY_BLOCOS,
    INITIAL_BLOCOS,
    condoId,
    blocos.filter((b) => b.id !== id)
  );

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('blocos')
        .delete()
        .eq('id', id)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao excluir bloco no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao excluir bloco no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'EXCLUIU_BLOCO',
    entidade: 'BLOCO',
    detalhes: `Bloco "${removedBloco?.nome || id}" removido da estrutura.`,
  });
}

export async function getApartamentos(): Promise<Apartamento[]> {
  const condoId = getActiveCondominiumId();
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        const { data, error } = await supabase
          .from('apartamentos')
          .select('*')
          .eq('condominium_id', condoId)
          .order('numero', { ascending: true });

        if (!error && data) {
          const mapped = data.map(mapApartamentoFromDb);
          setLocalForCondo(STORAGE_KEY_APTOS, INITIAL_APTOS, condoId, mapped);
          return mapped;
        }
      } else {
        const { apartamentos } = await getEstruturaCondominioPublica(condoId);
        return apartamentos;
      }
    } catch (err) {
      console.warn('Erro ao buscar apartamentos no Supabase:', err);
    }
  }
  return getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS).filter(
    (a) => a.condominiumId === condoId
  );
}

export async function addApartamento(
  data: Omit<Apartamento, 'id' | 'condominiumId'>,
  targetCondoId?: string
): Promise<Apartamento> {
  const condoId = targetCondoId || getActiveCondominiumId();
  const aptos = getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS).filter(
    (a) => a.condominiumId === condoId
  );
  const novo: Apartamento = {
    id: `apto_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    condominiumId: condoId,
    ...data,
  };
  aptos.push(novo);
  setLocalForCondo(STORAGE_KEY_APTOS, INITIAL_APTOS, condoId, aptos);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('apartamentos')
        .upsert(mapApartamentoToDb(novo), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar apartamento no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar apartamento no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'CRIOU_APARTAMENTO',
    entidade: 'APARTAMENTO',
    detalhes: `Unidade Apto ${novo.numero}${novo.blocoNome ? ` (${novo.blocoNome})` : ''} cadastrada.`,
  });

  return novo;
}

export async function deleteApartamento(id: string): Promise<void> {
  const condoId = getActiveCondominiumId();
  const aptos = getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS).filter(
    (a) => a.condominiumId === condoId
  );
  const removedApto = aptos.find((a) => a.id === id);
  setLocalForCondo(
    STORAGE_KEY_APTOS,
    INITIAL_APTOS,
    condoId,
    aptos.filter((a) => a.id !== id)
  );

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('apartamentos')
        .delete()
        .eq('id', id)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao excluir apartamento no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao excluir apartamento no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'EXCLUIU_APARTAMENTO',
    entidade: 'APARTAMENTO',
    detalhes: `Unidade Apto ${removedApto?.numero || id} removida.`,
  });
}

export interface BuscaApartamentoBancoResult {
  apartamento: Apartamento | null;
  apartamentosEncontrados: Apartamento[];
  moradores: User[];
  origem: 'BANCO' | 'CACHE';
}

export async function buscarApartamentoEMoradoresNoBanco(
  apartamentoNumero: string,
  blocoId?: string
): Promise<BuscaApartamentoBancoResult> {
  const condoId = getActiveCondominiumId();
  const raw = apartamentoNumero.trim();
  const normalized = raw
    .replace(/^(?:apartamento|apto?|ap|unidade|unid|casa|sala|lote)\.?\s*[:#\-_.=]?\s*/i, '')
    .trim();
  if (!normalized) {
    return { apartamento: null, apartamentosEncontrados: [], moradores: [], origem: 'CACHE' };
  }

  const strippedZeros = /^\d+$/.test(normalized) ? String(Number(normalized)) : '';
  const candidateNums = Array.from(
    new Set(
      [normalized, strippedZeros, raw]
        .map((v) => v.replace(/[,()*]/g, '').trim())
        .filter(Boolean)
    )
  );

  if (isSupabaseConfigured() && supabase) {
    try {
      let aptosQuery = supabase
        .from('apartamentos')
        .select('*')
        .eq('condominium_id', condoId);

      if (candidateNums.length === 1) {
        aptosQuery = aptosQuery.ilike('numero', candidateNums[0]);
      } else {
        aptosQuery = aptosQuery.or(candidateNums.map((n) => `numero.ilike.${n}`).join(','));
      }

      const { data: aptosData, error: aptosErr } = await aptosQuery;
      if (!aptosErr && Array.isArray(aptosData)) {
        const encontrados = aptosData.map(mapApartamentoFromDb);
        const escolhido =
          (blocoId ? encontrados.find((a) => a.blocoId === blocoId) : undefined) ||
          (encontrados.length === 1 ? encontrados[0] : undefined) ||
          encontrados[0] ||
          null;

        if (!escolhido) {
          return { apartamento: null, apartamentosEncontrados: [], moradores: [], origem: 'BANCO' };
        }

        const { data: usersData, error: usersErr } = await supabase
          .from('usuarios')
          .select('*')
          .eq('condominium_id', condoId)
          .eq('role', 'MORADOR')
          .eq('status', 'ATIVO')
          .eq('apartamento_id', escolhido.id);

        const moradores = !usersErr && Array.isArray(usersData) ? usersData.map(mapUsuarioFromDb) : [];
        return {
          apartamento: escolhido,
          apartamentosEncontrados: encontrados,
          moradores,
          origem: 'BANCO',
        };
      }
    } catch (err) {
      console.warn('Erro ao buscar apartamento e moradores no banco:', err);
    }
  }

  const localAptos = getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS).filter(
    (a) =>
      a.condominiumId === condoId &&
      candidateNums.some((n) => a.numero.trim().toLowerCase() === n.toLowerCase())
  );
  const escolhidoLocal =
    (blocoId ? localAptos.find((a) => a.blocoId === blocoId) : undefined) || localAptos[0] || null;
  const localMoradores = escolhidoLocal
    ? getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
        (u) =>
          u.condominiumId === condoId &&
          u.role === 'MORADOR' &&
          u.status === 'ATIVO' &&
          u.apartamentoId === escolhidoLocal.id
      )
    : [];

  return {
    apartamento: escolhidoLocal,
    apartamentosEncontrados: localAptos,
    moradores: localMoradores,
    origem: 'CACHE',
  };
}

export async function buscarMoradoresPorApartamentoIdNoBanco(apartamentoId: string): Promise<User[]> {
  const condoId = getActiveCondominiumId();
  const cleanId = apartamentoId.trim();
  if (!cleanId) return [];

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('*')
        .eq('condominium_id', condoId)
        .eq('role', 'MORADOR')
        .eq('status', 'ATIVO')
        .eq('apartamento_id', cleanId);

      if (!error && Array.isArray(data)) {
        return data.map(mapUsuarioFromDb);
      }
    } catch (err) {
      console.warn('Erro ao buscar moradores por apartamento_id no Supabase:', err);
    }
  }

  return getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
    (u) =>
      u.condominiumId === condoId &&
      u.role === 'MORADOR' &&
      u.status === 'ATIVO' &&
      u.apartamentoId === cleanId
  );
}

export interface ContextoCodigoBarrasBanco {
  apartamentoNumero: string;
  blocoId?: string;
  blocoNome?: string;
  empresaEntrega?: string;
  origem: 'BANCO' | 'CACHE';
}

export async function buscarContextoPorCodigoBarrasNoBanco(
  codigoBarras: string
): Promise<ContextoCodigoBarrasBanco | null> {
  const condoId = getActiveCondominiumId();
  const codigoLimpo = codigoBarras.trim();
  if (codigoLimpo.length < 4) return null;

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('entregas')
        .select('apartamento_numero, bloco_id, bloco_nome, empresa_entrega')
        .eq('condominium_id', condoId)
        .eq('codigo_barras', codigoLimpo)
        .order('timestamp_chegada', { ascending: false })
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0 && data[0].apartamento_numero) {
        return {
          apartamentoNumero: String(data[0].apartamento_numero),
          blocoId: data[0].bloco_id || undefined,
          blocoNome: data[0].bloco_nome || undefined,
          empresaEntrega: data[0].empresa_entrega || undefined,
          origem: 'BANCO',
        };
      }
    } catch (err) {
      console.warn('Erro ao buscar histórico de código de barras no Supabase:', err);
    }
  }

  const localDeliveries = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) =>
      e.condominiumId === condoId &&
      e.codigoBarras &&
      e.codigoBarras.trim().toLowerCase() === codigoLimpo.toLowerCase()
  );
  if (localDeliveries.length > 0) {
    const latest = [...localDeliveries].sort((a, b) => b.timestampChegada - a.timestampChegada)[0];
    if (latest.apartamentoNumero) {
      return {
        apartamentoNumero: latest.apartamentoNumero,
        blocoId: latest.blocoId,
        blocoNome: latest.blocoNome,
        empresaEntrega: latest.empresaEntrega,
        origem: 'CACHE',
      };
    }
  }

  return null;
}

// ============================================================================
// API DE USUÁRIOS (ADMIN, PORTEIRO, MORADOR) - ISOLADA POR CONDOMÍNIO
// ============================================================================

export async function getUsuarios(): Promise<User[]> {
  const condoId = getActiveCondominiumId();
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('*')
        .eq('condominium_id', condoId);
      if (!error && data) {
        const mapped = data.map(mapUsuarioFromDb);
        setLocalForCondo(STORAGE_KEY_USERS, INITIAL_USERS, condoId, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar usuários no Supabase:', err);
    }
  }
  return getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
    (u) => u.condominiumId === condoId
  );
}

export async function getMoradores(): Promise<User[]> {
  const users = await getUsuarios();
  return users.filter((u) => u.role === 'MORADOR');
}

export async function getPorteiros(): Promise<User[]> {
  const users = await getUsuarios();
  return users.filter((u) => u.role === 'PORTEIRO');
}

export async function addUsuario(
  data: Omit<User, 'id' | 'condominiumId' | 'criadoEm'> & { senha?: string }
): Promise<User> {
  const condoId = getActiveCondominiumId();
  const users = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
    (u) => u.condominiumId === condoId
  );
  const emailNorm = data.email.trim().toLowerCase();

  if (users.some((u) => u.email.toLowerCase() === emailNorm)) {
    throw new Error('Já existe um usuário cadastrado com este e-mail.');
  }

  if (isSupabaseConfigured() && supabase) {
    const { data: existingRemote } = await supabase
      .from('usuarios')
      .select('id')
      .eq('condominium_id', condoId)
      .ilike('email', emailNorm)
      .maybeSingle();
    if (existingRemote) {
      throw new Error('Já existe um usuário cadastrado com este e-mail.');
    }
  }

  let createdAuthUserId: string | undefined;

  if (isSupabaseConfigured() && supabase && data.senha && data.senha.trim().length >= 6) {
    const ephemeral = getEphemeralSupabaseClient();
    if (ephemeral) {
      const { data: authData, error: authErr } = await ephemeral.auth.signUp({
        email: emailNorm,
        password: data.senha.trim(),
        options: {
          data: {
            nome: data.nome.trim(),
            role: data.role,
            condominium_id: condoId,
          },
        },
      });
      if (authErr) {
        throw new Error(translateAuthError(authErr.message));
      }
      createdAuthUserId = authData.user?.id;
    }
  }

  const { senha: _ignoredSenha, ...userFields } = data;
  const novo: User = {
    id: `user_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    condominiumId: condoId,
    criadoEm: new Date().toISOString().split('T')[0],
    ...userFields,
    email: emailNorm,
    ...(createdAuthUserId ? { authUserId: createdAuthUserId } : {}),
  };

  users.push(novo);
  setLocalForCondo(STORAGE_KEY_USERS, INITIAL_USERS, condoId, users);

  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.from('usuarios').upsert(mapUsuarioToDb(novo), { onConflict: 'id' });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'CADASTROU_USUARIO',
    entidade: 'USUARIO',
    detalhes: `Cadastrou ${novo.nome} (${novo.role}) - ${novo.email}.`,
  });

  return novo;
}

export async function updateUsuario(id: string, data: Partial<User>): Promise<User> {
  const condoId = getActiveCondominiumId();
  let users = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
    (u) => u.condominiumId === condoId
  );
  let index = users.findIndex((u) => u.id === id);
  if (index === -1) {
    users = await getUsuarios();
    index = users.findIndex((u) => u.id === id);
  }
  if (index === -1) throw new Error('Usuário não encontrado');
  users[index] = { ...users[index], ...data };
  setLocalForCondo(STORAGE_KEY_USERS, INITIAL_USERS, condoId, users);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('usuarios')
        .upsert(mapUsuarioToDb(users[index]), { onConflict: 'id' });
      if (error) console.warn('Erro ao atualizar usuário no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao atualizar usuário no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'ATUALIZOU_USUARIO',
    entidade: 'USUARIO',
    detalhes: `Atualizou dados de ${users[index].nome} (${users[index].role}).`,
  });

  return users[index];
}

export async function toggleUsuarioStatus(id: string, motivo?: string): Promise<User> {
  const condoId = getActiveCondominiumId();
  let users = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS).filter(
    (u) => u.condominiumId === condoId
  );
  let user = users.find((u) => u.id === id);
  if (!user) {
    users = await getUsuarios();
    user = users.find((u) => u.id === id);
  }
  if (!user) throw new Error('Usuário não encontrado');

  const nextStatus: 'ATIVO' | 'INATIVO' = user.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
  const nowBr = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data: rpcUser, error: rpcErr } = await supabase.rpc('desligar_ou_alterar_status_usuario', {
        p_usuario_id: id,
        p_novo_status: nextStatus,
        p_motivo: motivo?.trim() || null,
      });

      if (!rpcErr && rpcUser) {
        const mapped = mapUsuarioFromDb(rpcUser);
        const idx = users.findIndex((u) => u.id === id);
        if (idx >= 0) users[idx] = mapped;
        setLocalForCondo(STORAGE_KEY_USERS, INITIAL_USERS, condoId, users);
        recordLocalAuditLog({
          condominiumId: condoId,
          acao: nextStatus === 'INATIVO' ? 'DESLIGOU_USUARIO' : 'REATIVOU_USUARIO',
          entidade: 'USUARIO',
          detalhes: `${nextStatus === 'INATIVO' ? 'Desligou/bloqueou' : 'Reativou'} ${mapped.nome} (${mapped.role})${motivo?.trim() ? ` - Motivo: ${motivo.trim()}` : ''}.`,
        });
        return mapped;
      }

      if (rpcErr && rpcErr.code !== 'PGRST202' && rpcErr.code !== '42883') {
        throw new Error(rpcErr.message || 'Erro ao alterar status do usuário.');
      }

      // Fallback caso a nova RPC ainda não tenha sido rodada no Supabase
      const { error } = await supabase
        .from('usuarios')
        .update({ status: nextStatus })
        .eq('id', id)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao alterar status no Supabase:', error.message);
    } catch (err) {
      if (err instanceof Error && !err.message.includes('desligar_ou_alterar_status_usuario')) {
        throw err;
      }
      console.warn('Erro ao alterar status no Supabase:', err);
    }
  }

  user.status = nextStatus;
  if (nextStatus === 'INATIVO') {
    user.desligadoEm = nowBr;
    user.motivoDesligamento = motivo?.trim() || undefined;
    user.sessaoRevogadaEm = Date.now();
  } else {
    user.desligadoEm = undefined;
    user.motivoDesligamento = undefined;
  }
  setLocalForCondo(STORAGE_KEY_USERS, INITIAL_USERS, condoId, users);

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: nextStatus === 'INATIVO' ? 'DESLIGOU_USUARIO' : 'REATIVOU_USUARIO',
    entidade: 'USUARIO',
    detalhes: `${nextStatus === 'INATIVO' ? 'Desligou/bloqueou' : 'Reativou'} ${user.nome} (${user.role})${motivo?.trim() ? ` - Motivo: ${motivo.trim()}` : ''}.`,
  });

  return user;
}

// ============================================================================
// API DE ENTREGAS & ENCOMENDAS (ISOLADA POR CONDOMÍNIO)
// ============================================================================

export async function getEntregas(): Promise<Entrega[]> {
  const condoId = getActiveCondominiumId();
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('entregas')
        .select('*')
        .eq('condominium_id', condoId)
        .order('timestamp_chegada', { ascending: false });

      if (!error && data) {
        const mapped = data.map(mapEntregaFromDb);
        setLocalForCondo(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES, condoId, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar entregas no Supabase:', err);
    }
  }

  const list = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) => e.condominiumId === condoId
  );
  return list.sort((a, b) => b.timestampChegada - a.timestampChegada);
}

export async function buscarEntregasRetiradasPorApartamento(apartamentoNumero: string): Promise<Entrega[]> {
  const condoId = getActiveCondominiumId();
  const numLimpo = apartamentoNumero.trim();
  if (!numLimpo) return [];

  const resultadosMap = new Map<string, Entrega>();

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('entregas')
        .select('*')
        .eq('condominium_id', condoId)
        .eq('status', 'RETIRADA')
        .ilike('apartamento_numero', numLimpo)
        .order('timestamp_retirada', { ascending: false });

      if (!error && data) {
        data.forEach((row) => {
          const item = mapEntregaFromDb(row);
          resultadosMap.set(item.id, item);
        });
        return Array.from(resultadosMap.values()).sort(
          (a, b) => (b.timestampRetirada || b.timestampChegada) - (a.timestampRetirada || a.timestampChegada)
        );
      }
    } catch (err) {
      console.warn('Erro ao buscar entregas retiradas no Supabase:', err);
    }
  }

  const localList = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) => e.condominiumId === condoId
  );

  localList.forEach((e) => {
    if (
      e.status === 'RETIRADA' &&
      e.apartamentoNumero.trim().toLowerCase() === numLimpo.toLowerCase()
    ) {
      resultadosMap.set(e.id, e);
    }
  });

  if (isFirebaseConfigured() && db) {
    try {
      const q = query(
        collection(db, 'entregas'),
        where('condominiumId', '==', condoId),
        where('apartamentoNumero', '==', numLimpo)
      );
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const item = docSnap.data() as Entrega;
        if (item.status === 'RETIRADA') {
          resultadosMap.set(item.id || docSnap.id, item);
        }
      });
    } catch (err) {
      console.warn('Erro ao buscar entregas retiradas no Firestore:', err);
    }
  }

  return Array.from(resultadosMap.values()).sort(
    (a, b) => (b.timestampRetirada || b.timestampChegada) - (a.timestampRetirada || a.timestampChegada)
  );
}

export interface NovaEntregaInput {
  apartamentoId: string;
  apartamentoNumero: string;
  blocoId?: string;
  blocoNome?: string;
  moradorPrincipalNome: string;
  moradorIds: string[];
  moradorNomes: string[];
  tipoEntrega: string;
  empresaEntrega: string;
  fotoUrl: string;
  observacao?: string;
  codigoBarras?: string;
  registradoPor: User;
}

export async function registrarNovaEntrega(input: NovaEntregaInput): Promise<Entrega> {
  const condoId = input.registradoPor.condominiumId || getActiveCondominiumId();
  const now = new Date();
  const dataChegada = now.toLocaleDateString('pt-BR');
  const horaChegada = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  let finalFotoUrl = input.fotoUrl;
  if (finalFotoUrl.startsWith('data:image')) {
    finalFotoUrl = await compressImageBase64(finalFotoUrl, 900, 0.8);
  }

  const entregaId = `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const novaEntrega: Entrega = {
    id: entregaId,
    condominiumId: condoId,
    blocoId: input.blocoId,
    blocoNome: input.blocoNome,
    apartamentoId: input.apartamentoId,
    apartamentoNumero: input.apartamentoNumero,
    moradorIds: input.moradorIds,
    moradorNomes: input.moradorNomes,
    moradorPrincipalNome: input.moradorPrincipalNome,
    registradoPorId: input.registradoPor.id,
    registradoPorNome: input.registradoPor.nome,
    tipoEntrega: input.tipoEntrega,
    empresaEntrega: input.empresaEntrega,
    fotoUrl: finalFotoUrl,
    dataChegada,
    horaChegada,
    timestampChegada: now.getTime(),
    status: 'AGUARDANDO_RETIRADA',
    observacao: input.observacao,
    ...(input.codigoBarras ? { codigoBarras: input.codigoBarras } : {}),
  };

  const entregas = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) => e.condominiumId === condoId
  );
  entregas.unshift(novaEntrega);
  setLocalForCondo(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES, condoId, entregas);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('entregas').upsert(mapEntregaToDb(novaEntrega), { onConflict: 'id' });
      if (error) console.warn('Erro ao sincronizar entrega com Supabase:', error.message);
    } catch (supErr) {
      console.warn('Aviso ao sincronizar entrega com Supabase:', supErr);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'entregas', entregaId), novaEntrega);
    } catch (firebaseErr) {
      console.warn('Aviso ao sincronizar com Firestore:', firebaseErr);
    }
  }

  for (const mId of input.moradorIds) {
    const notif: PushNotification = {
      id: `notif_${Date.now()}_${mId}`,
      entregaId: novaEntrega.id,
      moradorId: mId,
      condominiumId: condoId,
      titulo: '📦 NOVA ENTREGA',
      corpo: `Olá, ${input.moradorPrincipalNome}! Sua encomenda de ${novaEntrega.empresaEntrega} chegou e está disponível na portaria.`,
      dataHora: `${dataChegada} às ${horaChegada}`,
      timestamp: Date.now(),
      lida: false,
      apartamentoNumero: novaEntrega.apartamentoNumero,
      empresaEntrega: novaEntrega.empresaEntrega,
      horaChegada: novaEntrega.horaChegada,
      fotoUrl: finalFotoUrl,
    };

    const notifs = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []);
    notifs.unshift(notif);
    setLocal(STORAGE_KEY_NOTIFS, notifs);

    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.from('notificacoes').upsert(mapNotificacaoToDb(notif), { onConflict: 'id' });
      } catch (err) {
        console.warn('Aviso ao salvar notificação no Supabase:', err);
      }
    }

    triggerPushEvent(notif);
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'REGISTROU_ENTREGA',
    entidade: 'ENTREGA',
    usuarioId: input.registradoPor.id,
    usuarioNome: input.registradoPor.nome,
    usuarioRole: input.registradoPor.role,
    detalhes: `Registrou ${novaEntrega.empresaEntrega} para Apto ${novaEntrega.apartamentoNumero} (${novaEntrega.moradorPrincipalNome}).`,
  });

  return novaEntrega;
}

export async function confirmarRetirada(
  entregaId: string,
  usuario: { id: string; nome: string },
  assinaturaUrl?: string
): Promise<Entrega> {
  const assinaturaLimpa = typeof assinaturaUrl === 'string' ? assinaturaUrl.trim() : '';
  if (!assinaturaLimpa) {
    throw new Error('A assinatura digital de retirada no aplicativo é obrigatória para confirmar e encerrar os avisos.');
  }

  const condoId = getActiveCondominiumId();
  let entregas = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) => e.condominiumId === condoId
  );
  let index = entregas.findIndex((e) => e.id === entregaId);
  if (index === -1 && isSupabaseConfigured() && supabase) {
    const { data } = await supabase
      .from('entregas')
      .select('*')
      .eq('id', entregaId)
      .eq('condominium_id', condoId)
      .maybeSingle();
    if (data) {
      entregas.unshift(mapEntregaFromDb(data));
      index = 0;
    }
  }
  if (index === -1) throw new Error('Entrega não encontrada');

  const now = new Date();
  const dataRetirada = now.toLocaleDateString('pt-BR');
  const horaRetirada = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const updated: Entrega = {
    ...entregas[index],
    status: 'RETIRADA',
    dataRetirada,
    horaRetirada,
    timestampRetirada: now.getTime(),
    retiradoPorId: usuario.id,
    retiradoPorNome: usuario.nome,
    assinaturaUrl: assinaturaLimpa,
  };

  entregas[index] = updated;
  setLocalForCondo(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES, condoId, entregas, true);

  // Encerra imediatamente todas as notificações e lembretes pendentes desta encomenda
  const notifs = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []);
  let notifsChanged = false;
  const updatedNotifs = notifs.map((n) => {
    if (n.entregaId === entregaId && n.condominiumId === condoId && !n.lida) {
      notifsChanged = true;
      return { ...n, lida: true };
    }
    return n;
  });
  if (notifsChanged) {
    setLocal(STORAGE_KEY_NOTIFS, updatedNotifs, true);
  }

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('entregas')
        .update({
          status: 'RETIRADA',
          data_retirada: dataRetirada,
          hora_retirada: horaRetirada,
          timestamp_retirada: now.getTime(),
          retirado_por_id: usuario.id,
          retirado_por_nome: usuario.nome,
          assinatura_url: assinaturaLimpa,
        })
        .eq('id', entregaId)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao atualizar retirada no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao atualizar retirada no Supabase:', err);
    }

    try {
      const { error: notifErr } = await supabase
        .from('notificacoes')
        .update({ lida: true })
        .eq('entrega_id', entregaId)
        .eq('condominium_id', condoId);
      if (notifErr) console.warn('Erro ao encerrar notificações da entrega no Supabase:', notifErr.message);
    } catch (err) {
      console.warn('Erro ao encerrar notificações da entrega no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await updateDoc(doc(db, 'entregas', entregaId), {
        status: 'RETIRADA',
        dataRetirada,
        horaRetirada,
        timestampRetirada: now.getTime(),
        retiradoPorId: usuario.id,
        retiradoPorNome: usuario.nome,
        assinaturaUrl: assinaturaLimpa,
      });
    } catch (err) {
      console.warn('Erro ao atualizar no Firestore:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'CONFIRMOU_RETIRADA',
    entidade: 'ENTREGA',
    usuarioId: usuario.id,
    usuarioNome: usuario.nome,
    detalhes: `Retirada assinada de ${updated.empresaEntrega} (Apto ${updated.apartamentoNumero}) por ${usuario.nome}.`,
  });

  return updated;
}

export async function cancelarEntrega(entregaId: string, usuario: { id: string; nome: string }): Promise<Entrega> {
  const condoId = getActiveCondominiumId();
  let entregas = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES).filter(
    (e) => e.condominiumId === condoId
  );
  let index = entregas.findIndex((e) => e.id === entregaId);
  if (index === -1 && isSupabaseConfigured() && supabase) {
    const { data } = await supabase
      .from('entregas')
      .select('*')
      .eq('id', entregaId)
      .eq('condominium_id', condoId)
      .maybeSingle();
    if (data) {
      entregas.unshift(mapEntregaFromDb(data));
      index = 0;
    }
  }
  if (index === -1) throw new Error('Entrega não encontrada');

  const updated: Entrega = {
    ...entregas[index],
    status: 'CANCELADA',
    observacao: `Cancelada por ${usuario.nome}`,
  };

  entregas[index] = updated;
  setLocalForCondo(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES, condoId, entregas);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('entregas')
        .update({
          status: 'CANCELADA',
          observacao: updated.observacao,
        })
        .eq('id', entregaId)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao cancelar entrega no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao cancelar entrega no Supabase:', err);
    }
  }

  recordLocalAuditLog({
    condominiumId: condoId,
    acao: 'CANCELOU_ENTREGA',
    entidade: 'ENTREGA',
    usuarioId: usuario.id,
    usuarioNome: usuario.nome,
    detalhes: `Cancelou entrega de ${updated.empresaEntrega} (Apto ${updated.apartamentoNumero}).`,
  });

  return updated;
}

// ============================================================================
// NOTIFICAÇÕES (ISOLADAS POR CONDOMÍNIO)
// ============================================================================

export async function getNotificacoes(moradorId?: string): Promise<PushNotification[]> {
  const condoId = getActiveCondominiumId();
  if (isSupabaseConfigured() && supabase) {
    try {
      let q = supabase
        .from('notificacoes')
        .select('*')
        .eq('condominium_id', condoId)
        .order('timestamp', { ascending: false });
      if (moradorId) {
        q = q.eq('morador_id', moradorId);
      }
      const { data, error } = await q;
      if (!error && data) {
        const mapped = data.map(mapNotificacaoFromDb);
        if (!moradorId) setLocalForCondo(STORAGE_KEY_NOTIFS, [], condoId, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar notificações no Supabase:', err);
    }
  }

  const list = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []).filter(
    (n) => n.condominiumId === condoId
  );
  if (!moradorId) return list;
  return list.filter((n) => n.moradorId === moradorId);
}

export async function marcarNotificacaoLida(id: string): Promise<void> {
  const condoId = getActiveCondominiumId();
  const notifs = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []);
  const index = notifs.findIndex((n) => n.id === id);
  if (index !== -1) {
    notifs[index].lida = true;
    setLocal(STORAGE_KEY_NOTIFS, notifs);
  }

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('notificacoes')
        .update({ lida: true })
        .eq('id', id)
        .eq('condominium_id', condoId);
      if (error) console.warn('Erro ao marcar notificação como lida no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao marcar notificação como lida no Supabase:', err);
    }
  }
}

// ============================================================================
// AUTENTICAÇÃO SEGURA MULTI-CONDOMÍNIO (SUPABASE AUTH + SESSÃO)
// ============================================================================

export interface RegisterData {
  nome: string;
  email: string;
  telefone: string;
  senha?: string;
  role: UserRole;
  condominiumId?: string;
  condominioNome?: string;
  codigoAcesso?: string;
  blocoId?: string;
  blocoNome?: string;
  apartamentoId?: string;
  apartamentoNumero?: string;
  novoBlocoNome?: string;
  novoAptoNumero?: string;
  isPrincipal?: boolean;
  turno?: string;
  cargo?: string;
}

export type RegisterResult = User & {
  requiresEmailConfirmation?: boolean;
  requiresAdminApproval?: boolean;
};

export async function registerUser(data: RegisterData): Promise<RegisterResult> {
  const emailNorm = data.email.trim().toLowerCase();
  const senhaLimpa = (data.senha || '').trim();

  if (isSupabaseConfigured() && supabase) {
    if (senhaLimpa.length < 6) {
      throw new Error('A senha deve ter pelo menos 6 caracteres para acesso seguro.');
    }

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: emailNorm,
      password: senhaLimpa,
      options: {
        data: {
          nome: data.nome.trim(),
          role: data.role,
        },
      },
    });

    if (signUpError) {
      throw new Error(translateAuthError(signUpError.message));
    }

    const authUser = signUpData.user;
    if (!authUser) {
      throw new Error('Não foi possível criar sua conta de autenticação. Tente novamente.');
    }

    const targetCondoId =
      data.role === 'ADMIN' ? null : data.condominiumId || getActiveCondominiumId();

    const { data: rpcResult, error: rpcError } = await supabase.rpc('completar_cadastro_usuario', {
      p_auth_user_id: authUser.id,
      p_nome: data.nome.trim(),
      p_email: emailNorm,
      p_telefone: data.telefone.trim(),
      p_role: data.role,
      p_condominium_id: targetCondoId,
      p_condominio_nome: data.role === 'ADMIN' ? data.condominioNome?.trim() || 'Novo Condomínio' : null,
      p_codigo_acesso: data.role === 'ADMIN' ? data.codigoAcesso?.trim().toUpperCase() || null : null,
      p_bloco_id: data.blocoId || null,
      p_bloco_nome: (data.blocoNome || data.novoBlocoNome || '').trim() || null,
      p_apartamento_id: data.apartamentoId || null,
      p_apartamento_numero: (data.apartamentoNumero || data.novoAptoNumero || '').trim() || null,
      p_is_principal: data.isPrincipal ?? data.role === 'MORADOR',
      p_turno: data.turno || null,
      p_cargo: data.cargo || null,
    });

    if (rpcError || !rpcResult?.usuario) {
      throw new Error(translateAuthError(rpcError?.message || 'Erro ao concluir cadastro no banco de dados.'));
    }

    const newUser = mapUsuarioFromDb(rpcResult.usuario);
    const createdCondo = rpcResult.condominio ? mapCondominioFromDb(rpcResult.condominio) : null;

    if (createdCondo) {
      saveCondoInCache(createdCondo);
      window.dispatchEvent(new CustomEvent('condominio-updated', { detail: createdCondo }));
    }

    // Segurança: conta de portaria criada fora do painel do síndico ou usuário já desligado não entra automaticamente
    if (newUser.status === 'INATIVO') {
      await supabase.auth.signOut().catch(() => {});
      localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
      return {
        ...newUser,
        requiresAdminApproval: true,
      };
    }

    // Se Supabase exigir confirmação de e-mail antes de liberar a sessão JWT
    if (!signUpData.session) {
      return {
        ...newUser,
        requiresEmailConfirmation: true,
      };
    }

    setLocal(STORAGE_KEY_CURRENT_USER, newUser);
    window.dispatchEvent(new Event('auth-changed'));
    return newUser;
  }

  // Fallback local (apenas quando Supabase não está configurado)
  const targetCondoId = data.condominiumId || getActiveCondominiumId();
  const allUsers = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
  if (allUsers.some((u) => u.email.toLowerCase() === emailNorm)) {
    throw new Error('Já existe uma conta cadastrada com este e-mail.');
  }

  let finalCondoId = targetCondoId;
  let finalBlocoId = data.blocoId;
  let finalAptoId = data.apartamentoId;

  if (data.role === 'ADMIN' && data.condominioNome?.trim()) {
    const newCondoId = `condo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newCondo: Condominio = {
      id: newCondoId,
      nome: data.condominioNome.trim(),
      endereco: 'Portaria Digital & Gestão de Encomendas',
      possuiBlocos: true,
      notifyMode: 'TODOS',
      criadoEm: new Date().toISOString().split('T')[0],
      logoUrl: '',
      codigoAcesso: data.codigoAcesso?.trim().toUpperCase() || generateCodigoAcesso(data.condominioNome),
      plano: 'PRO',
      ativo: true,
    };
    saveCondoInCache(newCondo);
    finalCondoId = newCondoId;
  }

  if (data.role === 'MORADOR') {
    const nomeBlocoInformado = (data.blocoNome || data.novoBlocoNome || '').trim();
    if (nomeBlocoInformado) {
      const blocos = await getBlocos();
      const existingBloco = blocos.find((b) => b.nome.toLowerCase() === nomeBlocoInformado.toLowerCase());
      if (existingBloco) {
        finalBlocoId = existingBloco.id;
      } else {
        const b = await addBloco(nomeBlocoInformado, finalCondoId);
        finalBlocoId = b.id;
      }
    }

    const numAptoInformado = (data.apartamentoNumero || data.novoAptoNumero || '').trim();
    if (numAptoInformado) {
      const aptos = await getApartamentos();
      const existingApto = aptos.find(
        (a) =>
          a.numero.toLowerCase() === numAptoInformado.toLowerCase() &&
          (!finalBlocoId || a.blocoId === finalBlocoId)
      );
      if (existingApto) {
        finalAptoId = existingApto.id;
      } else {
        const blocos = await getBlocos();
        const bloco = blocos.find((b) => b.id === finalBlocoId);
        const a = await addApartamento(
          {
            blocoId: finalBlocoId,
            blocoNome: bloco?.nome || 'Bloco Geral',
            numero: numAptoInformado,
          },
          finalCondoId
        );
        finalAptoId = a.id;
      }
    }
  }

  const isPorteiroSelfSignup = data.role === 'PORTEIRO';
  const newUser: User = {
    id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    nome: data.nome.trim(),
    email: emailNorm,
    telefone: data.telefone.trim(),
    role: data.role,
    condominiumId: finalCondoId,
    blocoId: finalBlocoId,
    apartamentoId: finalAptoId,
    isPrincipal: data.isPrincipal ?? data.role === 'MORADOR',
    status: isPorteiroSelfSignup ? 'INATIVO' : 'ATIVO',
    motivoDesligamento: isPorteiroSelfSignup ? 'Aguardando aprovação do síndico' : undefined,
    cargo: data.cargo?.trim(),
    turno: data.turno?.trim(),
    criadoEm: new Date().toISOString().split('T')[0],
  };

  allUsers.push(newUser);
  setLocal(STORAGE_KEY_USERS, allUsers);

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'usuarios', newUser.id), newUser);
    } catch (err) {
      console.warn('Erro ao salvar no Firestore:', err);
    }
  }

  if (isPorteiroSelfSignup) {
    localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
    return {
      ...newUser,
      requiresAdminApproval: true,
    };
  }

  setLocal(STORAGE_KEY_CURRENT_USER, newUser);
  window.dispatchEvent(new Event('auth-changed'));
  return newUser;
}

export async function login(email: string, pass: string): Promise<User> {
  const emailNorm = email.trim().toLowerCase();

  if (isSupabaseConfigured() && supabase) {
    if (!pass) {
      throw new Error('Digite sua senha para entrar.');
    }

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: emailNorm,
      password: pass,
    });

    if (authError || !authData.user) {
      throw new Error(translateAuthError(authError?.message || 'E-mail ou senha incorretos.'));
    }

    const { data: profileData, error: profileErr } = await supabase.rpc('vincular_meu_usuario');
    if (profileErr || !profileData?.usuario) {
      await supabase.auth.signOut();
      throw new Error('Perfil de usuário não encontrado no condomínio. Faça o cadastro primeiro.');
    }

    const loggedUser = mapUsuarioFromDb(profileData.usuario);
    if (loggedUser.status === 'INATIVO') {
      await supabase.auth.signOut();
      throw new Error('Este usuário foi desativado pelo síndico do condomínio.');
    }

    if (profileData.condominio) {
      const condo = mapCondominioFromDb(profileData.condominio);
      if (condo.ativo === false) {
        await supabase.auth.signOut();
        throw new Error('Este condomínio está temporariamente suspenso. Entre em contato com o suporte.');
      }
      saveCondoInCache(condo);
      window.dispatchEvent(new CustomEvent('condominio-updated', { detail: condo }));
    }

    setLocal(STORAGE_KEY_CURRENT_USER, loggedUser);
    window.dispatchEvent(new Event('auth-changed'));
    return loggedUser;
  }

  // Fallback local quando sem Supabase
  const users = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
  const user = users.find((u) => u.email.toLowerCase() === emailNorm);
  if (!user) {
    throw new Error('E-mail não cadastrado. Verifique a digitação ou cadastre-se.');
  }
  if (user.status === 'INATIVO') {
    throw new Error('Este usuário foi desativado pelo administrador.');
  }
  setActiveCondominiumId(user.condominiumId);
  setLocal(STORAGE_KEY_CURRENT_USER, user);
  window.dispatchEvent(new Event('auth-changed'));
  return user;
}

export async function restoreAuthenticatedSession(): Promise<User | null> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
        return null;
      }
      const { data: profileData, error } = await supabase.rpc('vincular_meu_usuario');
      if (!error && profileData?.usuario) {
        const user = mapUsuarioFromDb(profileData.usuario);
        if (user.status === 'INATIVO') {
          await supabase.auth.signOut().catch(() => {});
          localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
          setSessionRevokedNotice('Seu acesso foi desativado ou desligado pela administração do condomínio.');
          return null;
        }
        if (profileData.condominio) {
          const condo = mapCondominioFromDb(profileData.condominio);
          if (condo.ativo === false) {
            await supabase.auth.signOut().catch(() => {});
            localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
            setSessionRevokedNotice('Este condomínio está temporariamente suspenso.');
            return null;
          }
          saveCondoInCache(condo);
        }
        localStorage.setItem(STORAGE_KEY_CURRENT_USER, JSON.stringify(user));
        return user;
      }

      // Se houver erro de rede/offline, só restaura cache local se o usuário não estiver marcado como INATIVO
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const cached = getCurrentUser();
        if (cached) {
          const localUsers = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
          const localMatch = localUsers.find((u) => u.id === cached.id);
          if (cached.status === 'INATIVO' || localMatch?.status === 'INATIVO') {
            localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
            return null;
          }
          return cached;
        }
      }

      localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
      return null;
    } catch (err) {
      console.warn('Erro ao restaurar sessão Supabase:', err);
      localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
      return null;
    }
  }

  const cached = getCurrentUser();
  if (!cached) return null;
  const localUsers = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
  const localMatch = localUsers.find((u) => u.id === cached.id);
  if (cached.status === 'INATIVO' || localMatch?.status === 'INATIVO') {
    localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
    setSessionRevokedNotice('Seu acesso foi desativado ou desligado pela administração do condomínio.');
    return null;
  }
  return cached;
}

export async function verificarSessaoAtivaUsuario(
  currentUser: User
): Promise<{ active: boolean; updatedUser?: User; reason?: string }> {
  // Verifica cache local primeiro (cobre testes locais / desligamento no mesmo navegador)
  try {
    const localUsers = getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
    const localMatch = localUsers.find((u) => u.id === currentUser.id);
    if (localMatch && localMatch.status === 'INATIVO') {
      const msg = 'Seu acesso foi bloqueado ou desligado pelo síndico do condomínio.';
      setSessionRevokedNotice(msg);
      logout();
      return { active: false, reason: msg };
    }
  } catch {
    // ignore
  }

  if (isSupabaseConfigured() && supabase) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { active: true };
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        const msg = 'Sua sessão foi encerrada. Faça login novamente.';
        setSessionRevokedNotice(msg);
        logout();
        return { active: false, reason: msg };
      }

      const { data: profileData, error } = await supabase.rpc('vincular_meu_usuario');
      if (error || !profileData?.usuario) {
        return { active: true };
      }

      const freshUser = mapUsuarioFromDb(profileData.usuario);
      if (freshUser.status === 'INATIVO') {
        const msg = freshUser.motivoDesligamento
          ? `Acesso bloqueado pelo síndico (${freshUser.motivoDesligamento}).`
          : 'Seu acesso foi encerrado pela administração do condomínio.';
        setSessionRevokedNotice(msg);
        logout();
        return { active: false, reason: msg };
      }

      if (profileData.condominio) {
        const condo = mapCondominioFromDb(profileData.condominio);
        if (condo.ativo === false) {
          const msg = 'Este condomínio está temporariamente suspenso.';
          setSessionRevokedNotice(msg);
          logout();
          return { active: false, reason: msg };
        }
      }

      localStorage.setItem(STORAGE_KEY_CURRENT_USER, JSON.stringify(freshUser));
      return { active: true, updatedUser: freshUser };
    } catch {
      return { active: true };
    }
  }

  return { active: true };
}

export function getCurrentUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CURRENT_USER);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function setCurrentUser(user: User | null): void {
  if (user) {
    setActiveCondominiumId(user.condominiumId);
    setLocal(STORAGE_KEY_CURRENT_USER, user);
  } else {
    localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
  }
  window.dispatchEvent(new Event('auth-changed'));
}

export function logout(): void {
  if (isSupabaseConfigured() && supabase) {
    supabase.auth.signOut().catch(() => {});
  }
  setCurrentUser(null);
}

export async function resetPassword(email: string): Promise<boolean> {
  const emailNorm = email.trim().toLowerCase();
  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.auth.resetPasswordForEmail(emailNorm, {
      redirectTo: window.location.origin,
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
    return true;
  }
  return true;
}

// ============================================================================
// API DE MOTORISTAS & ENTREGAS DE MOTORISTAS NA PORTARIA (ISOLADA POR CONDO)
// ============================================================================

export function normalizeDocumento(docStr: string): string {
  return docStr.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export async function getMotoristas(): Promise<Motorista[]> {
  const condoId = getActiveCondominiumId();
  let local = getLocal<Motorista[]>(STORAGE_KEY_MOTORISTAS, []).filter(
    (m) => m.condominiumId === condoId
  );

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas')
        .select('*')
        .eq('condominium_id', condoId)
        .order('ultima_entrega_timestamp', { ascending: false });

      if (!error && data) {
        const remote = data.map(mapMotoristaFromDb);
        setLocalForCondo(STORAGE_KEY_MOTORISTAS, [], condoId, remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar motoristas no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const q = query(collection(db, 'motoristas'), where('condominiumId', '==', condoId));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const remote = snap.docs.map((d) => d.data() as Motorista);
        const mergedMap = new Map<string, Motorista>();
        local.forEach((m) => mergedMap.set(m.documentoNormalizado || m.id, m));
        remote.forEach((m) => mergedMap.set(m.documentoNormalizado || m.id, m));
        local = Array.from(mergedMap.values());
        setLocalForCondo(STORAGE_KEY_MOTORISTAS, [], condoId, local);
      }
    } catch (err) {
      console.warn('Erro ao buscar motoristas no Firestore:', err);
    }
  }
  return local.sort((a, b) => b.ultimaEntregaTimestamp - a.ultimaEntregaTimestamp);
}

export async function consultarMotoristaPorDocumento(documento: string): Promise<Motorista | null> {
  const condoId = getActiveCondominiumId();
  const norm = normalizeDocumento(documento);
  if (!norm) return null;

  const localList = getLocal<Motorista[]>(STORAGE_KEY_MOTORISTAS, []).filter(
    (m) => m.condominiumId === condoId
  );
  const localFound = localList.find((m) => m.documentoNormalizado === norm);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas')
        .select('*')
        .eq('condominium_id', condoId)
        .eq('documento_normalizado', norm)
        .maybeSingle();

      if (!error && data) {
        const remote = mapMotoristaFromDb(data);
        const idx = localList.findIndex((m) => m.documentoNormalizado === norm);
        if (idx >= 0) {
          localList[idx] = remote;
        } else {
          localList.unshift(remote);
        }
        setLocalForCondo(STORAGE_KEY_MOTORISTAS, [], condoId, localList);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao consultar motorista no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const q = query(
        collection(db, 'motoristas'),
        where('condominiumId', '==', condoId),
        where('documentoNormalizado', '==', norm)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const remote = snap.docs[0].data() as Motorista;
        const idx = localList.findIndex((m) => m.documentoNormalizado === norm);
        if (idx >= 0) {
          localList[idx] = remote;
        } else {
          localList.unshift(remote);
        }
        setLocalForCondo(STORAGE_KEY_MOTORISTAS, [], condoId, localList);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao consultar motorista no Firestore:', err);
    }
  }

  return localFound || null;
}

export async function getRegistrosMotoristas(): Promise<RegistroMotorista[]> {
  const condoId = getActiveCondominiumId();
  let local = getLocal<RegistroMotorista[]>(STORAGE_KEY_MOTORISTAS_REGISTROS, []).filter(
    (r) => r.condominiumId === condoId
  );

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas_registros')
        .select('*')
        .eq('condominium_id', condoId)
        .order('timestamp', { ascending: false });

      if (!error && data) {
        const remote = data.map(mapRegistroMotoristaFromDb);
        setLocalForCondo(STORAGE_KEY_MOTORISTAS_REGISTROS, [], condoId, remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar registros de motoristas no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const q = query(collection(db, 'motoristas_registros'), where('condominiumId', '==', condoId));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const remote = snap.docs.map((d) => d.data() as RegistroMotorista);
        const mergedMap = new Map<string, RegistroMotorista>();
        local.forEach((r) => mergedMap.set(r.id, r));
        remote.forEach((r) => mergedMap.set(r.id, r));
        local = Array.from(mergedMap.values());
        setLocalForCondo(STORAGE_KEY_MOTORISTAS_REGISTROS, [], condoId, local);
      }
    } catch (err) {
      console.warn('Erro ao buscar registros de motoristas no Firestore:', err);
    }
  }
  return local.sort((a, b) => b.timestamp - a.timestamp);
}

export interface CadastroMotoristaInput {
  nome: string;
  documento: string;
  placaVeiculo: string;
  empresa: string;
  registradoPor: User;
}

export async function registrarEntregaMotorista(
  input: CadastroMotoristaInput
): Promise<{ motorista: Motorista; registro: RegistroMotorista; isRecorrente: boolean }> {
  const condoId = input.registradoPor.condominiumId || getActiveCondominiumId();
  const now = new Date();
  const dataStr = now.toLocaleDateString('pt-BR');
  const horaStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const timestamp = now.getTime();

  const documentoLimpo = input.documento.trim();
  const norm = normalizeDocumento(documentoLimpo);
  const placaLimpa = input.placaVeiculo.trim().toUpperCase();
  const nomeLimpo = input.nome.trim();
  const empresaLimpa = input.empresa.trim();

  const motoristas = getLocal<Motorista[]>(STORAGE_KEY_MOTORISTAS, []).filter(
    (m) => m.condominiumId === condoId
  );
  const existingIdx = motoristas.findIndex((m) => m.documentoNormalizado === norm);
  const existing = existingIdx >= 0 ? motoristas[existingIdx] : await consultarMotoristaPorDocumento(documentoLimpo);
  const isRecorrente = Boolean(existing);

  const motorista: Motorista = existing
    ? {
        ...existing,
        nome: nomeLimpo,
        documento: documentoLimpo,
        placaVeiculo: placaLimpa,
        empresa: empresaLimpa,
        ultimaEntregaData: dataStr,
        ultimaEntregaHora: horaStr,
        ultimaEntregaTimestamp: timestamp,
        totalEntregas: (existing.totalEntregas || 1) + 1,
        registradoPorId: input.registradoPor.id,
        registradoPorNome: input.registradoPor.nome,
      }
    : {
        id: `mot_${condoId}_${norm || timestamp}`,
        condominiumId: condoId,
        nome: nomeLimpo,
        documento: documentoLimpo,
        documentoNormalizado: norm,
        placaVeiculo: placaLimpa,
        empresa: empresaLimpa,
        criadoEm: `${dataStr} às ${horaStr}`,
        ultimaEntregaData: dataStr,
        ultimaEntregaHora: horaStr,
        ultimaEntregaTimestamp: timestamp,
        totalEntregas: 1,
        registradoPorId: input.registradoPor.id,
        registradoPorNome: input.registradoPor.nome,
      };

  if (existingIdx >= 0) {
    motoristas[existingIdx] = motorista;
  } else {
    motoristas.unshift(motorista);
  }
  setLocalForCondo(STORAGE_KEY_MOTORISTAS, [], condoId, motoristas);

  const registro: RegistroMotorista = {
    id: `reg_mot_${timestamp}`,
    motoristaId: motorista.id,
    condominiumId: condoId,
    nome: nomeLimpo,
    documento: documentoLimpo,
    placaVeiculo: placaLimpa,
    empresa: empresaLimpa,
    data: dataStr,
    hora: horaStr,
    timestamp,
    registradoPorId: input.registradoPor.id,
    registradoPorNome: input.registradoPor.nome,
  };

  const registros = getLocal<RegistroMotorista[]>(STORAGE_KEY_MOTORISTAS_REGISTROS, []).filter(
    (r) => r.condominiumId === condoId
  );
  registros.unshift(registro);
  setLocalForCondo(STORAGE_KEY_MOTORISTAS_REGISTROS, [], condoId, registros);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error: motErr } = await supabase
        .from('motoristas')
        .upsert(mapMotoristaToDb(motorista), { onConflict: 'condominium_id,documento_normalizado' });
      if (motErr) console.warn('Erro ao salvar motorista no Supabase:', motErr.message);

      const { error: regErr } = await supabase
        .from('motoristas_registros')
        .upsert(mapRegistroMotoristaToDb(registro), { onConflict: 'id' });
      if (regErr) console.warn('Erro ao salvar registro de motorista no Supabase:', regErr.message);
    } catch (err) {
      console.warn('Erro ao sincronizar motorista com Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'motoristas', motorista.id), motorista, { merge: true });
      await setDoc(doc(db, 'motoristas_registros', registro.id), registro);
    } catch (err) {
      console.warn('Erro ao sincronizar motorista com Firestore:', err);
    }
  }

  return { motorista, registro, isRecorrente };
}
