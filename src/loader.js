import { TIMEOUT_IN_MILLISECONDS_BY_EVENT } from "./config.js";
import { onMessagesUpsert } from "./middlewares/onMesssagesUpsert.js";
import { onGroupParticipantsUpdate } from "./middlewares/onGroupParticipantsUpdate.js";
import { getX9Status } from "./utils/database.js";
import { errorLog } from "./utils/logger.js";

/**
 * Loader de Eventos do Bot - Multiconexão
 * Centraliza e isola os eventos de cada socket/instância.
 */
export function load(socket) {
  if (!socket) return;

  // Função interna para limpar JIDs (remover sufixos de device :1, :2 etc)
  const cleanJid = (jid) => jid ? jid.replace(/:[0-9][0-9]|:[0-9]/g, "") : "";

  /**
   * Handler seguro para executar callbacks de eventos sem derrubar a aplicação
   */
  const safeEventHandler = async (callback, data, eventName) => {
    try {
      await callback(data);
    } catch (error) {
      const msg = error.message || "";
      // Lista de erros que devem ser ignorados para manter o terminal limpo
      const silentErrors = [
        "rate-overlimit", 
        "Connection Closed", 
        "Bad MAC", 
        "Stream Errored", 
        "undefined.js", 
        "isZero",
        "not logged in",
        "stream closed"
      ];
      
      if (silentErrors.some(m => msg.includes(m))) return;
      
      // Só loga o que for realmente importante
      errorLog(`[EVENTO: ${eventName}]: ${msg}`);
    }
  };

  // --- 1. RECEBIMENTO DE MENSAGENS ---
  socket.ev.on("messages.upsert", async (data) => {
    if (!data.messages || data.messages.length === 0) return;
    
    const startProcess = Date.now();
    
    // Pequeno delay configurado para evitar atropelo de mensagens em multiconexão
    setTimeout(() => {
      safeEventHandler(async () => {
        // Envia para o middleware processar comandos e logs
        await onMessagesUpsert({ socket, messages: data.messages, startProcess });
      }, data, "messages.upsert");
    }, TIMEOUT_IN_MILLISECONDS_BY_EVENT);
  });

  // --- 2. ENTRADA/SAÍDA DE MEMBROS ---
  socket.ev.on("group-participants.update", async (data) => {
    if (!data.id || !data.action) return;
    
    await safeEventHandler(
      () => onGroupParticipantsUpdate({ 
        socket, 
        remoteJid: data.id, 
        data, 
        action: data.action 
      }),
      data,
      "group-participants.update"
    );
  });

  // --- 3. MONITOR X9 (ALTERAÇÕES NAS CONFIGURAÇÕES DO GRUPO) ---
  socket.ev.on("groups.update", async (updates) => {
    for (const update of updates) {
      await safeEventHandler(async () => {
        // Se o grupo não tiver o X9 ativo no banco de dados, ignora
        if (!update.id || !getX9Status(update.id)) return;
        
        const authorRaw = update.author || "";
        if (!authorRaw) return;

        const author = cleanJid(authorRaw);
        const fofoqueiroMencao = author.split('@')[0];

        // Caso mude o nome do grupo
        if (update.subject) {
          await socket.sendMessage(update.id, { 
            text: `📢 *NOME DO GRUPO ALTERADO!*\n\nO @${fofoqueiroMencao} mexeu no nome para: *${update.subject}*.\n\nFicou uma porcaria, mas quem sou eu para julgar? 🤡`, 
            mentions: [author] 
          });
        }
        
        // Caso mude a descrição
        if (update.desc) {
          await socket.sendMessage(update.id, { 
            text: `📝 *DESCRIÇÃO DO GRUPO ALTERADA!*\n\nO @${fofoqueiroMencao} resolveu atualizar a descrição. Aposto que ninguém vai ler esse testamento... 🙄`, 
            mentions: [author] 
          });
        }
        
        // Caso abra ou feche o grupo para mensagens
        if (update.announce !== undefined) {
          const estado = update.announce ? "FECHOU O GRUPO" : "ABRIU O GRUPO";
          await socket.sendMessage(update.id, { 
            text: `🤫 *MUDANÇA NAS CONFIGURAÇÕES!*\n\nO @${fofoqueiroMencao} ${estado}.`, 
            mentions: [author] 
          });
        }
      }, update, "groups.update");
    }
  });
}