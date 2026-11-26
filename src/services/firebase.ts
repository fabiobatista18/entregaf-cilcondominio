import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  getDocs, 
  getDoc, 
  setDoc, 
  updateDoc, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot 
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getStorage, ref, uploadString, getDownloadURL } from 'firebase/storage';
import { User, UserRole, Condominio, Bloco, Apartamento, Entrega, PushNotification, AuditLog, Motorista, RegistroMotorista } from '../types';
import {
  supabase,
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
    console.log('🔥 Firebase inicializado com sucesso usando variáveis de ambiente!');
  } catch (err) {
    console.warn('Aviso ao inicializar Firebase nativo, operando com persistência integrada:', err);
  }
}

export const db = dbInstance;
export const auth = authInstance;
export const storage = storageInstance;

// ============================================================================
// DADOS INICIAIS SEED / PERSISTÊNCIA LOCAL REATIVOS
// Garante funcionamento instantâneo no navegador / Expo mesmo antes do Firebase
// ============================================================================

const STORAGE_KEY_CONDO = 'entrega_facil_condominio';
const STORAGE_KEY_BLOCOS = 'entrega_facil_blocos';
const STORAGE_KEY_APTOS = 'entrega_facil_apartamentos';
const STORAGE_KEY_USERS = 'entrega_facil_usuarios';
const STORAGE_KEY_DELIVERIES = 'entrega_facil_entregas';
const STORAGE_KEY_NOTIFS = 'entrega_facil_notificacoes';
const STORAGE_KEY_CURRENT_USER = 'entrega_facil_current_user';
const STORAGE_KEY_MOTORISTAS = 'entrega_facil_motoristas';
const STORAGE_KEY_MOTORISTAS_REGISTROS = 'entrega_facil_motoristas_registros';

const INITIAL_CONDO: Condominio = {
  id: 'condo_jardim_01',
  nome: 'Condomínio Residencial Jardim',
  endereco: 'Av. das Palmeiras, 1420 - Jardim das Flores',
  possuiBlocos: true,
  notifyMode: 'TODOS',
  criadoEm: '2026-01-15',
  logoUrl: '',
};

const INITIAL_BLOCOS: Bloco[] = [
  { id: 'bloco_a', condominiumId: 'condo_jardim_01', nome: 'Bloco A' },
  { id: 'bloco_b', condominiumId: 'condo_jardim_01', nome: 'Bloco B' },
];

const INITIAL_APTOS: Apartamento[] = [
  { id: 'apto_101', condominiumId: 'condo_jardim_01', blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '101', andar: '1º Andar' },
  { id: 'apto_102', condominiumId: 'condo_jardim_01', blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '102', andar: '1º Andar' },
  { id: 'apto_103', condominiumId: 'condo_jardim_01', blocoId: 'bloco_a', blocoNome: 'Bloco A', numero: '103', andar: '1º Andar' },
  { id: 'apto_201', condominiumId: 'condo_jardim_01', blocoId: 'bloco_b', blocoNome: 'Bloco B', numero: '201', andar: '2º Andar' },
  { id: 'apto_202', condominiumId: 'condo_jardim_01', blocoId: 'bloco_b', blocoNome: 'Bloco B', numero: '202', andar: '2º Andar' },
];

const INITIAL_USERS: User[] = [
  {
    id: 'user_admin',
    nome: 'Roberto Síndico',
    email: 'admin@condominio.com',
    telefone: '(11) 98765-4321',
    role: 'ADMIN',
    condominiumId: 'condo_jardim_01',
    status: 'ATIVO',
    criadoEm: '2026-01-15',
  },
  {
    id: 'user_porteiro_carlos',
    nome: 'Carlos Porteiro',
    email: 'porteiro@condominio.com',
    telefone: '(11) 97777-8888',
    role: 'PORTEIRO',
    condominiumId: 'condo_jardim_01',
    status: 'ATIVO',
    criadoEm: '2026-01-20',
  },
  {
    id: 'user_morador_joao',
    nome: 'João da Silva',
    email: 'joao@email.com',
    telefone: '(11) 99123-4567',
    role: 'MORADOR',
    condominiumId: 'condo_jardim_01',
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
    condominiumId: 'condo_jardim_01',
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
    condominiumId: 'condo_jardim_01',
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
    condominiumId: 'condo_jardim_01',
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
    condominiumId: 'condo_jardim_01',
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
    condominiumId: 'condo_jardim_01',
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
  }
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

function setLocal<T>(key: string, val: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    // Dispatch storage event for tab sync
    window.dispatchEvent(new Event('storage-updated'));
  } catch (err) {
    console.warn('Tentando recuperar espaço para salvar:', err);
    try {
      // Em caso de cota cheia por imagens, liberar entregas antigas não essenciais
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
      window.dispatchEvent(new Event('storage-updated'));
    } catch (innerErr) {
      console.error('Erro crítico ao salvar no localStorage:', innerErr);
    }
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

function triggerPushEvent(notif: PushNotification) {
  pushListeners.forEach((fn) => fn(notif));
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

// ============================================================================
// API DE CONDOMÍNIO E ESTRUTURA
// ============================================================================

export async function getCondominio(): Promise<Condominio> {
  const local = getLocal<Condominio>(STORAGE_KEY_CONDO, INITIAL_CONDO);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('condominios')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const remote = mapCondominioFromDb(data);
        setLocal(STORAGE_KEY_CONDO, remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar condomínio no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const docSnap = await getDoc(doc(db, 'condominio', local.id || 'condo_jardim_01'));
      if (docSnap.exists()) {
        const remote = docSnap.data() as Condominio;
        setLocal(STORAGE_KEY_CONDO, remote);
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
  };
  setLocal(STORAGE_KEY_CONDO, updated);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('condominios')
        .upsert(mapCondominioToDb(updated), { onConflict: 'id' });
      if (error) console.warn('Erro ao atualizar condomínio no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao atualizar condomínio no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'condominio', updated.id || 'condo_jardim_01'), updated, { merge: true });
    } catch (err) {
      console.warn('Erro ao atualizar condomínio no Firestore:', err);
    }
  }

  // Notificar toda a aplicação imediatamente
  window.dispatchEvent(new Event('storage-updated'));
  window.dispatchEvent(new CustomEvent('condominio-updated', { detail: updated }));
  return updated;
}

export async function getBlocos(): Promise<Bloco[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.from('blocos').select('*').order('nome', { ascending: true });
      if (!error && data && data.length > 0) {
        const mapped = data.map(mapBlocoFromDb);
        setLocal(STORAGE_KEY_BLOCOS, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar blocos no Supabase:', err);
    }
  }
  return getLocal<Bloco[]>(STORAGE_KEY_BLOCOS, INITIAL_BLOCOS);
}

export async function addBloco(nome: string): Promise<Bloco> {
  const blocos = await getBlocos();
  const novo: Bloco = {
    id: `bloco_${Date.now()}`,
    condominiumId: 'condo_jardim_01',
    nome: nome.trim(),
  };
  blocos.push(novo);
  setLocal(STORAGE_KEY_BLOCOS, blocos);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('blocos').upsert(mapBlocoToDb(novo), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar bloco no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar bloco no Supabase:', err);
    }
  }

  return novo;
}

export async function deleteBloco(id: string): Promise<void> {
  const blocos = await getBlocos();
  setLocal(STORAGE_KEY_BLOCOS, blocos.filter((b) => b.id !== id));

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('blocos').delete().eq('id', id);
      if (error) console.warn('Erro ao excluir bloco no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao excluir bloco no Supabase:', err);
    }
  }
}

export async function getApartamentos(): Promise<Apartamento[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.from('apartamentos').select('*').order('numero', { ascending: true });
      if (!error && data && data.length > 0) {
        const mapped = data.map(mapApartamentoFromDb);
        setLocal(STORAGE_KEY_APTOS, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar apartamentos no Supabase:', err);
    }
  }
  return getLocal<Apartamento[]>(STORAGE_KEY_APTOS, INITIAL_APTOS);
}

export async function addApartamento(data: Omit<Apartamento, 'id' | 'condominiumId'>): Promise<Apartamento> {
  const aptos = await getApartamentos();
  const novo: Apartamento = {
    id: `apto_${Date.now()}`,
    condominiumId: 'condo_jardim_01',
    ...data,
  };
  aptos.push(novo);
  setLocal(STORAGE_KEY_APTOS, aptos);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('apartamentos').upsert(mapApartamentoToDb(novo), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar apartamento no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar apartamento no Supabase:', err);
    }
  }

  return novo;
}

export async function deleteApartamento(id: string): Promise<void> {
  const aptos = await getApartamentos();
  setLocal(STORAGE_KEY_APTOS, aptos.filter((a) => a.id !== id));

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('apartamentos').delete().eq('id', id);
      if (error) console.warn('Erro ao excluir apartamento no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao excluir apartamento no Supabase:', err);
    }
  }
}

// ============================================================================
// API DE USUÁRIOS (ADMIN, PORTEIRO, MORADOR)
// ============================================================================

export async function getUsuarios(): Promise<User[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.from('usuarios').select('*');
      if (!error && data && data.length > 0) {
        const mapped = data.map(mapUsuarioFromDb);
        setLocal(STORAGE_KEY_USERS, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar usuários no Supabase:', err);
    }
  }
  return getLocal<User[]>(STORAGE_KEY_USERS, INITIAL_USERS);
}

export async function getMoradores(): Promise<User[]> {
  const users = await getUsuarios();
  return users.filter((u) => u.role === 'MORADOR');
}

export async function getPorteiros(): Promise<User[]> {
  const users = await getUsuarios();
  return users.filter((u) => u.role === 'PORTEIRO');
}

export async function addUsuario(data: Omit<User, 'id' | 'condominiumId' | 'criadoEm'>): Promise<User> {
  const users = await getUsuarios();
  const novo: User = {
    id: `user_${Date.now()}`,
    condominiumId: 'condo_jardim_01',
    criadoEm: new Date().toISOString().split('T')[0],
    ...data,
  };
  users.push(novo);
  setLocal(STORAGE_KEY_USERS, users);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('usuarios').upsert(mapUsuarioToDb(novo), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar usuário no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar usuário no Supabase:', err);
    }
  }

  return novo;
}

export async function updateUsuario(id: string, data: Partial<User>): Promise<User> {
  const users = await getUsuarios();
  const index = users.findIndex((u) => u.id === id);
  if (index === -1) throw new Error('Usuário não encontrado');
  users[index] = { ...users[index], ...data };
  setLocal(STORAGE_KEY_USERS, users);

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

  return users[index];
}

export async function toggleUsuarioStatus(id: string): Promise<User> {
  const users = await getUsuarios();
  const user = users.find((u) => u.id === id);
  if (!user) throw new Error('Usuário não encontrado');
  user.status = user.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
  setLocal(STORAGE_KEY_USERS, users);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('usuarios')
        .update({ status: user.status })
        .eq('id', id);
      if (error) console.warn('Erro ao alterar status no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao alterar status no Supabase:', err);
    }
  }

  return user;
}

// ============================================================================
// API DE ENTREGAS & ENCOMENDAS
// ============================================================================

export async function getEntregas(): Promise<Entrega[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('entregas')
        .select('*')
        .order('timestamp_chegada', { ascending: false });

      if (!error && data) {
        const mapped = data.map(mapEntregaFromDb);
        setLocal(STORAGE_KEY_DELIVERIES, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar entregas no Supabase:', err);
    }
  }

  const list = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES);
  // Sort descending by timestamp
  return list.sort((a, b) => b.timestampChegada - a.timestampChegada);
}

export async function buscarEntregasRetiradasPorApartamento(apartamentoNumero: string): Promise<Entrega[]> {
  const numLimpo = apartamentoNumero.trim();
  if (!numLimpo) return [];

  const resultadosMap = new Map<string, Entrega>();

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('entregas')
        .select('*')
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

  const localList = getLocal<Entrega[]>(STORAGE_KEY_DELIVERIES, INITIAL_DELIVERIES);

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
  const now = new Date();
  const dataChegada = now.toLocaleDateString('pt-BR');
  const horaChegada = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  // Comprime a foto caso seja base64
  let finalFotoUrl = input.fotoUrl;
  if (finalFotoUrl.startsWith('data:image')) {
    finalFotoUrl = await compressImageBase64(finalFotoUrl, 900, 0.8);
  }

  const entregaId = `ent_${Date.now()}`;
  const novaEntrega: Entrega = {
    id: entregaId,
    condominiumId: 'condo_jardim_01',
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

  // Salva no banco local
  const entregas = await getEntregas();
  entregas.unshift(novaEntrega);
  setLocal(STORAGE_KEY_DELIVERIES, entregas);

  // Persiste no Supabase se configurado
  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('entregas').upsert(mapEntregaToDb(novaEntrega), { onConflict: 'id' });
      if (error) console.warn('Erro ao sincronizar entrega com Supabase:', error.message);
    } catch (supErr) {
      console.warn('Aviso ao sincronizar entrega com Supabase:', supErr);
    }
  }

  // Se Firebase estiver configurado no .env, tenta persistir no Firestore também
  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'entregas', entregaId), novaEntrega);
      console.log('📦 Entrega sincronizada com o Firestore com sucesso!');
    } catch (firebaseErr) {
      console.warn('Aviso ao sincronizar com Firestore:', firebaseErr);
    }
  }

  // Gera e despacha notificação push para os moradores do apartamento
  for (const mId of input.moradorIds) {
    const notif: PushNotification = {
      id: `notif_${Date.now()}_${mId}`,
      entregaId: novaEntrega.id,
      moradorId: mId,
      condominiumId: 'condo_jardim_01',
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

    // Dispara alerta reativo em tempo real
    triggerPushEvent(notif);
  }

  return novaEntrega;
}

export async function confirmarRetirada(
  entregaId: string, 
  usuario: { id: string; nome: string },
  assinaturaUrl?: string
): Promise<Entrega> {
  const entregas = await getEntregas();
  const index = entregas.findIndex((e) => e.id === entregaId);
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
    ...(assinaturaUrl ? { assinaturaUrl } : {}),
  };

  entregas[index] = updated;
  setLocal(STORAGE_KEY_DELIVERIES, entregas);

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
          ...(assinaturaUrl ? { assinatura_url: assinaturaUrl } : {}),
        })
        .eq('id', entregaId);
      if (error) console.warn('Erro ao atualizar retirada no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao atualizar retirada no Supabase:', err);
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
        ...(assinaturaUrl ? { assinaturaUrl } : {}),
      });
    } catch (err) {
      console.warn('Erro ao atualizar no Firestore:', err);
    }
  }

  return updated;
}

export async function cancelarEntrega(entregaId: string, usuario: { id: string; nome: string }): Promise<Entrega> {
  const entregas = await getEntregas();
  const index = entregas.findIndex((e) => e.id === entregaId);
  if (index === -1) throw new Error('Entrega não encontrada');

  const updated: Entrega = {
    ...entregas[index],
    status: 'CANCELADA',
    observacao: `Cancelada por ${usuario.nome}`,
  };

  entregas[index] = updated;
  setLocal(STORAGE_KEY_DELIVERIES, entregas);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase
        .from('entregas')
        .update({
          status: 'CANCELADA',
          observacao: updated.observacao,
        })
        .eq('id', entregaId);
      if (error) console.warn('Erro ao cancelar entrega no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao cancelar entrega no Supabase:', err);
    }
  }

  return updated;
}

// ============================================================================
// NOTIFICAÇÕES
// ============================================================================

export async function getNotificacoes(moradorId?: string): Promise<PushNotification[]> {
  if (isSupabaseConfigured() && supabase) {
    try {
      let q = supabase.from('notificacoes').select('*').order('timestamp', { ascending: false });
      if (moradorId) {
        q = q.eq('morador_id', moradorId);
      }
      const { data, error } = await q;
      if (!error && data) {
        const mapped = data.map(mapNotificacaoFromDb);
        if (!moradorId) setLocal(STORAGE_KEY_NOTIFS, mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('Erro ao buscar notificações no Supabase:', err);
    }
  }

  const list = getLocal<PushNotification[]>(STORAGE_KEY_NOTIFS, []);
  if (!moradorId) return list;
  return list.filter((n) => n.moradorId === moradorId);
}

export async function marcarNotificacaoLida(id: string): Promise<void> {
  const notifs = await getNotificacoes();
  const index = notifs.findIndex((n) => n.id === id);
  if (index !== -1) {
    notifs[index].lida = true;
    setLocal(STORAGE_KEY_NOTIFS, notifs);
  }

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('notificacoes').update({ lida: true }).eq('id', id);
      if (error) console.warn('Erro ao marcar notificação como lida no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao marcar notificação como lida no Supabase:', err);
    }
  }
}

// ============================================================================
// AUTENTICAÇÃO SIMULADA & GESTÃO DE SESSÃO
// ============================================================================

export interface RegisterData {
  nome: string;
  email: string;
  telefone: string;
  senha?: string;
  role: UserRole;
  condominiumId?: string;
  condominioNome?: string;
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

export async function registerUser(data: RegisterData): Promise<User> {
  const users = await getUsuarios();
  const emailNorm = data.email.trim().toLowerCase();

  if (users.some((u) => u.email.toLowerCase() === emailNorm)) {
    throw new Error('Já existe uma conta cadastrada com este e-mail.');
  }

  let finalCondoId = data.condominiumId || 'condo_jardim_01';
  let finalBlocoId = data.blocoId;
  let finalAptoId = data.apartamentoId;

  // Se o síndico informou o nome do condomínio
  if (data.role === 'ADMIN' && data.condominioNome?.trim()) {
    const condo = await updateCondominio({ nome: data.condominioNome.trim() });
    finalCondoId = condo.id;
  }

  // Se for morador e tiver informado bloco e apto (manualmente ou selecionado)
  if (data.role === 'MORADOR') {
    const nomeBlocoInformado = (data.blocoNome || data.novoBlocoNome || '').trim();
    if (nomeBlocoInformado) {
      const blocos = await getBlocos();
      const existingBloco = blocos.find((b) => b.nome.toLowerCase() === nomeBlocoInformado.toLowerCase());
      if (existingBloco) {
        finalBlocoId = existingBloco.id;
      } else {
        const b = await addBloco(nomeBlocoInformado);
        finalBlocoId = b.id;
      }
    }

    const numAptoInformado = (data.apartamentoNumero || data.novoAptoNumero || '').trim();
    if (numAptoInformado) {
      const aptos = await getApartamentos();
      const existingApto = aptos.find((a) => 
        a.numero.toLowerCase() === numAptoInformado.toLowerCase() && 
        (!finalBlocoId || a.blocoId === finalBlocoId)
      );
      if (existingApto) {
        finalAptoId = existingApto.id;
      } else {
        const blocos = await getBlocos();
        const bloco = blocos.find((b) => b.id === finalBlocoId);
        const a = await addApartamento({
          blocoId: finalBlocoId,
          blocoNome: bloco?.nome || 'Bloco Geral',
          numero: numAptoInformado,
        });
        finalAptoId = a.id;
      }
    }
  }

  const newUser: User = {
    id: `user_${Date.now()}`,
    nome: data.nome.trim(),
    email: emailNorm,
    telefone: data.telefone.trim(),
    role: data.role,
    condominiumId: finalCondoId,
    blocoId: finalBlocoId,
    apartamentoId: finalAptoId,
    isPrincipal: data.isPrincipal ?? (data.role === 'MORADOR'),
    status: 'ATIVO',
    cargo: data.cargo?.trim(),
    turno: data.turno?.trim(),
    criadoEm: new Date().toISOString().split('T')[0],
  };

  users.push(newUser);
  setLocal(STORAGE_KEY_USERS, users);
  setLocal(STORAGE_KEY_CURRENT_USER, newUser);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error } = await supabase.from('usuarios').upsert(mapUsuarioToDb(newUser), { onConflict: 'id' });
      if (error) console.warn('Erro ao salvar usuário no Supabase:', error.message);
    } catch (err) {
      console.warn('Erro ao salvar usuário no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      await setDoc(doc(db, 'usuarios', newUser.id), newUser);
    } catch (err) {
      console.warn('Erro ao salvar no Firestore:', err);
    }
  }

  window.dispatchEvent(new Event('auth-changed'));
  window.dispatchEvent(new Event('storage-updated'));
  return newUser;
}

export async function login(email: string, pass: string): Promise<User> {
  const users = await getUsuarios();
  const user = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  if (!user) {
    throw new Error('E-mail não cadastrado. Verifique a digitação ou cadastre-se.');
  }
  if (user.status === 'INATIVO') {
    throw new Error('Este usuário foi desativado pelo administrador.');
  }
  setLocal(STORAGE_KEY_CURRENT_USER, user);
  window.dispatchEvent(new Event('auth-changed'));
  window.dispatchEvent(new Event('storage-updated'));
  return user;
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
    setLocal(STORAGE_KEY_CURRENT_USER, user);
  } else {
    localStorage.removeItem(STORAGE_KEY_CURRENT_USER);
  }
  window.dispatchEvent(new Event('auth-changed'));
  window.dispatchEvent(new Event('storage-updated'));
}

export function logout(): void {
  setCurrentUser(null);
}

export async function resetPassword(email: string): Promise<boolean> {
  // Simulação amigável de recuperação de senha
  console.log(`Link de redefinição de senha enviado para: ${email}`);
  return true;
}

// ============================================================================
// API DE MOTORISTAS & ENTREGAS DE MOTORISTAS NA PORTARIA
// ============================================================================

export function normalizeDocumento(docStr: string): string {
  return docStr.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export async function getMotoristas(): Promise<Motorista[]> {
  let local = getLocal<Motorista[]>(STORAGE_KEY_MOTORISTAS, []);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas')
        .select('*')
        .order('ultima_entrega_timestamp', { ascending: false });

      if (!error && data) {
        const remote = data.map(mapMotoristaFromDb);
        setLocal(STORAGE_KEY_MOTORISTAS, remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar motoristas no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const snap = await getDocs(collection(db, 'motoristas'));
      if (!snap.empty) {
        const remote = snap.docs.map((d) => d.data() as Motorista);
        const mergedMap = new Map<string, Motorista>();
        local.forEach((m) => mergedMap.set(m.documentoNormalizado || m.id, m));
        remote.forEach((m) => mergedMap.set(m.documentoNormalizado || m.id, m));
        local = Array.from(mergedMap.values());
        setLocal(STORAGE_KEY_MOTORISTAS, local);
      }
    } catch (err) {
      console.warn('Erro ao buscar motoristas no Firestore:', err);
    }
  }
  return local.sort((a, b) => b.ultimaEntregaTimestamp - a.ultimaEntregaTimestamp);
}

export async function consultarMotoristaPorDocumento(documento: string): Promise<Motorista | null> {
  const norm = normalizeDocumento(documento);
  if (!norm) return null;

  const localList = getLocal<Motorista[]>(STORAGE_KEY_MOTORISTAS, []);
  const localFound = localList.find((m) => m.documentoNormalizado === norm);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas')
        .select('*')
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
        setLocal(STORAGE_KEY_MOTORISTAS, localList);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao consultar motorista no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const q = query(collection(db, 'motoristas'), where('documentoNormalizado', '==', norm));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const remote = snap.docs[0].data() as Motorista;
        const idx = localList.findIndex((m) => m.documentoNormalizado === norm);
        if (idx >= 0) {
          localList[idx] = remote;
        } else {
          localList.unshift(remote);
        }
        setLocal(STORAGE_KEY_MOTORISTAS, localList);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao consultar motorista no Firestore:', err);
    }
  }

  return localFound || null;
}

export async function getRegistrosMotoristas(): Promise<RegistroMotorista[]> {
  let local = getLocal<RegistroMotorista[]>(STORAGE_KEY_MOTORISTAS_REGISTROS, []);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from('motoristas_registros')
        .select('*')
        .order('timestamp', { ascending: false });

      if (!error && data) {
        const remote = data.map(mapRegistroMotoristaFromDb);
        setLocal(STORAGE_KEY_MOTORISTAS_REGISTROS, remote);
        return remote;
      }
    } catch (err) {
      console.warn('Erro ao buscar registros de motoristas no Supabase:', err);
    }
  }

  if (isFirebaseConfigured() && db) {
    try {
      const snap = await getDocs(collection(db, 'motoristas_registros'));
      if (!snap.empty) {
        const remote = snap.docs.map((d) => d.data() as RegistroMotorista);
        const mergedMap = new Map<string, RegistroMotorista>();
        local.forEach((r) => mergedMap.set(r.id, r));
        remote.forEach((r) => mergedMap.set(r.id, r));
        local = Array.from(mergedMap.values());
        setLocal(STORAGE_KEY_MOTORISTAS_REGISTROS, local);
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
  const now = new Date();
  const dataStr = now.toLocaleDateString('pt-BR');
  const horaStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const timestamp = now.getTime();

  const documentoLimpo = input.documento.trim();
  const norm = normalizeDocumento(documentoLimpo);
  const placaLimpa = input.placaVeiculo.trim().toUpperCase();
  const nomeLimpo = input.nome.trim();
  const empresaLimpa = input.empresa.trim();

  const motoristas = await getMotoristas();
  const existingIdx = motoristas.findIndex((m) => m.documentoNormalizado === norm);
  const existing = existingIdx >= 0 ? motoristas[existingIdx] : null;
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
        id: `mot_${norm || timestamp}`,
        condominiumId: 'condo_jardim_01',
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
  setLocal(STORAGE_KEY_MOTORISTAS, motoristas);

  const registro: RegistroMotorista = {
    id: `reg_mot_${timestamp}`,
    motoristaId: motorista.id,
    condominiumId: 'condo_jardim_01',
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

  const registros = getLocal<RegistroMotorista[]>(STORAGE_KEY_MOTORISTAS_REGISTROS, []);
  registros.unshift(registro);
  setLocal(STORAGE_KEY_MOTORISTAS_REGISTROS, registros);

  if (isSupabaseConfigured() && supabase) {
    try {
      const { error: motErr } = await supabase
        .from('motoristas')
        .upsert(mapMotoristaToDb(motorista), { onConflict: 'documento_normalizado' });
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

