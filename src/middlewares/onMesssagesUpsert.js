/**
 * Evento chamado quando uma mensagem é recebida
 * Otimizado para Multiconexão e Terminal Limpo
 * By: Gemini AI & Leandro Rocha
 */
import { DEVELOPER_MODE } from "../config.js";
import { badMacHandler } from "../utils/badMacHandler.js";
import { checkIfMemberIsMuted } from "../utils/database.js";
import { dynamicCommand } from "../utils/dynamicCommand.js";
import {
  GROUP_PARTICIPANT_ADD,
  GROUP_PARTICIPANT_LEAVE,
  isAddOrLeave,
  isAtLeastMinutesInPast,
} from "../utils/index.js";
import { loadCommonFunctions } from "../utils/loadCommonFunctions.js";
import { errorLog, infoLog } from "../utils/logger.js";
import { customMiddleware } from "./customMiddleware.js";
import { messageHandler } from "./messageHandler.js";
import { onGroupParticipantsUpdate } from "./onGroupParticipantsUpdate.js";

export async function onMessagesUpsert({ socket, messages, startProcess }) {
  if (!messages || !messages.length) return;

  for (const webMessage of messages) {
    // 1. Filtro Anti-Crash e Anti-Status
    if (!webMessage?.message || webMessage.key.remoteJid === 'status@broadcast') continue;

    // 🛑 [TRAVA ANTI-LOOP] 🛑
    // Se a mensagem veio do próprio bot (fromMe: true), ignoramos completamente.
    // Isso impede que o bot responda a si mesmo ou que outros bots entrem em loop.
    if (webMessage.key.fromMe) continue;

    if (DEVELOPER_MODE) {
      infoLog(`📩 Mensagem recebida de: ${webMessage.key.remoteJid}`);
    }

    try {
      const timestamp = webMessage.messageTimestamp;
      const ts = typeof timestamp === 'object' ? (timestamp.low || timestamp) : timestamp;
      
      // 2. Ignora mensagens antigas
      if (isAtLeastMinutesInPast(ts)) continue;

      // Importante: Passando o socket da instância atual para o handler
      messageHandler(socket, webMessage);

      // 3. Trata entrada e saída de membros
      if (webMessage.messageStubType && isAddOrLeave.includes(webMessage.messageStubType)) {
        let action = webMessage.messageStubType === GROUP_PARTICIPANT_ADD ? "add" : "remove";
        const participant = webMessage.messageStubParameters?.[0];

        if (participant) {
            await customMiddleware({
              socket,
              webMessage,
              type: "participant",
              action,
              data: participant,
              commonFunctions: null,
            });

            await onGroupParticipantsUpdate({
              data: participant,
              remoteJid: webMessage.key.remoteJid,
              socket,
              action,
            });
        }
        continue;
      }

      // 4. Verifica Mute
      const jidLimpo = (webMessage?.key?.participant || webMessage?.key?.remoteJid)?.replace(/:[0-9][0-9]|:[0-9]/g, "");
      if (jidLimpo && checkIfMemberIsMuted(webMessage?.key?.remoteJid, jidLimpo)) {
        try {
          await socket.sendMessage(webMessage.key.remoteJid, { delete: webMessage.key });
        } catch (e) {}
        continue;
      }

      // 5. Verificação de conteúdo
      const hasContent = !!(
        webMessage.message.conversation ||
        webMessage.message.extendedTextMessage ||
        webMessage.message.imageMessage ||
        webMessage.message.videoMessage ||
        webMessage.message.buttonsResponseMessage ||
        webMessage.message.templateButtonReplyMessage ||
        webMessage.message.listResponseMessage
      );

      if (!hasContent) continue;

      // --- PROCESSAMENTO DE COMANDOS ---
      const commonFunctions = loadCommonFunctions({ socket, webMessage });
      
      if (!commonFunctions) continue;

      await customMiddleware({
        socket,
        webMessage,
        type: "message",
        commonFunctions,
      });

      // 6. Execução do comando dinâmico
      await dynamicCommand(commonFunctions, startProcess).catch(err => {
          const msg = err.message || "";
          const isSilent = ["commands", "undefined", "rate-overlimit", "isZero"].some(term => msg.includes(term));
          if (!isSilent) {
              errorLog(`[COMANDO]: ${msg}`);
          }
      });

    } catch (error) {
      if (badMacHandler.handleError(error, "message-processing")) continue;
      const errMsg = error.message || "";
      if (!errMsg.includes("rate-overlimit") && !errMsg.includes("Connection Closed")) {
        errorLog(`[ERRO MENSAGEM]: ${errMsg}`);
      }
      continue;
    }
  }
}