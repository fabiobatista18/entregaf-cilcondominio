const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();

/**
 * Cloud Function disparada quando uma nova entrega é registrada no Firestore.
 * Localiza os moradores vinculados ao condomínio/apartamento e envia a notificação Push via FCM.
 */
exports.onNovaEntregaCriada = functions.firestore
  .document("entregas/{entregaId}")
  .onCreate(async (snap, context) => {
    const entrega = snap.data();
    const entregaId = context.params.entregaId;

    if (!entrega || !entrega.apartamentoId || !entrega.condominiumId) {
      console.log("Entrega inválida para notificação:", entregaId);
      return null;
    }

    try {
      // 1. Buscar configuração do condomínio (notificar todos ou apenas principal)
      const condoDoc = await db.collection("condominios").doc(entrega.condominiumId).get();
      const notifyMode = condoDoc.exists && condoDoc.data().notifyMode ? condoDoc.data().notifyMode : "TODOS";

      // 2. Buscar moradores vinculados a este apartamento
      let moradoresQuery = db
        .collection("usuarios")
        .where("condominiumId", "==", entrega.condominiumId)
        .where("apartamentoId", "==", entrega.apartamentoId)
        .where("role", "==", "MORADOR")
        .where("status", "==", "ATIVO");

      if (notifyMode === "PRINCIPAL") {
        moradoresQuery = moradoresQuery.where("isPrincipal", "==", true);
      }

      const moradoresSnap = await moradoresQuery.get();

      if (moradoresSnap.empty) {
        console.log(`Nenhum morador ativo encontrado para o Apto ${entrega.apartamentoNumero}`);
        return null;
      }

      const tokens = [];
      const notificacoesBatch = db.batch();

      moradoresSnap.forEach((moradorDoc) => {
        const morador = moradorDoc.data();
        if (morador.fcmTokens && Array.isArray(morador.fcmTokens)) {
          tokens.push(...morador.fcmTokens);
        }

        // Salvar registro de notificação para o morador na coleção 'notificacoes'
        const notifRef = db.collection("notificacoes").doc();
        notificacoesBatch.set(notifRef, {
          id: notifRef.id,
          entregaId: entregaId,
          moradorId: moradorDoc.id,
          condominiumId: entrega.condominiumId,
          titulo: "📦 NOVA ENTREGA",
          corpo: `Olá, ${morador.nome}! Sua encomenda de ${entrega.empresaEntrega} chegou e está disponível na portaria.`,
          dataHora: `${entrega.dataChegada} às ${entrega.horaChegada}`,
          timestamp: Date.now(),
          lida: false,
          apartamentoNumero: entrega.apartamentoNumero,
          empresaEntrega: entrega.empresaEntrega,
          horaChegada: entrega.horaChegada,
          fotoUrl: entrega.fotoUrl || null,
        });
      });

      await notificacoesBatch.commit();

      if (tokens.length === 0) {
        console.log("Nenhum token FCM registrado para os moradores deste apartamento.");
        return null;
      }

      // 3. Montar payload do Firebase Cloud Messaging (FCM)
      const payload = {
        notification: {
          title: "📦 NOVA ENTREGA",
          body: `Olá! Sua encomenda chegou na portaria.\n📍 Apartamento: ${entrega.apartamentoNumero}\n📦 Entrega: ${entrega.empresaEntrega}\n🕐 Chegada: ${entrega.horaChegada}\n\nToque para visualizar.`,
        },
        data: {
          entregaId: entregaId,
          apartamentoNumero: String(entrega.apartamentoNumero),
          empresaEntrega: String(entrega.empresaEntrega),
          tipo: "NOVA_ENTREGA",
          click_action: "FLUTTER_NOTIFICATION_CLICK", // compatibilidade mobile
        },
      };

      // 4. Enviar mensagem multicast
      const response = await admin.messaging().sendEachForMulticast({
        tokens: [...new Set(tokens)], // remove duplicados
        notification: payload.notification,
        data: payload.data,
      });

      console.log(`Push enviado com sucesso para ${response.successCount} dispositivos.`);
      return response;
    } catch (error) {
      console.error("Erro ao enviar notificação push:", error);
      return null;
    }
  });
