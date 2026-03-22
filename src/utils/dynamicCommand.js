/**
 * Direcionador de comandos.
 * @author Dev Gui
 * @modified para Modo Deus (Leandro) - REMOVIDO RESPOSTA DE PREFIXO PARA EVITAR LOOP
 */
import { BOT_EMOJI, ONLY_GROUP_ID } from "../config.js";
import {
  DangerError,
  InvalidParameterError,
  WarningError,
} from "../errors/index.js";
import {
  checkPermission,
  hasTypeAndCommand,
  isAdmin,
  isBotOwner,
  isLink,
  verifyPrefix,
} from "../middlewares/index.js";
import { badMacHandler } from "./badMacHandler.js";
import {
  getAutoResponderResponse,
  getPrefix,
  isActiveAntiLinkGroup,
  isActiveAutoResponderGroup,
  isActiveGroup,
  isActiveOnlyAdmins,
  getBlockedCommands,
} from "./database.js";
import { findCommandImport } from "./index.js";
import { errorLog } from "./logger.js";

export async function dynamicCommand(paramsHandler, startProcess) {
  const {
    commandName,
    fullMessage,
    prefix,
    remoteJid,
    sendErrorReply,
    sendReact,
    sendReply,
    sendWarningReply,
    socket,
    userLid,
    webMessage,
  } = paramsHandler;

  // 🛡️ TRAVA EXTRA: Ignora se a mensagem vier de mim mesmo ou de outro bot (BAE5)
  if (webMessage.key.fromMe || webMessage.key.id.startsWith('BAE5')) {
    return;
  }

  const activeGroup = isActiveGroup(remoteJid);
  const isOwner = isBotOwner({ userLid });

  // --- TRAVA ANTI-LINK ---
  if (activeGroup && isActiveAntiLinkGroup(remoteJid) && isLink(fullMessage)) {
    if (!userLid) return;
    if (!(await isAdmin({ remoteJid, userLid, socket })) && !isOwner) {
      await socket.groupParticipantsUpdate(remoteJid, [userLid], "remove");
      await sendReply("🚫 *LIXO NO LIXO!* Anti-link ativado. Tchau, gracinha! 👋💅");
      await socket.sendMessage(remoteJid, {
        delete: {
          remoteJid,
          fromMe: false,
          id: webMessage.key.id,
          participant: webMessage.key.participant,
        },
      });
      return;
    }
  }

  const { type, command } = await findCommandImport(commandName);

  // --- TRAVA DE COMANDO BLOQUEADO ---
  if (activeGroup && !isOwner && commandName) {
    const blockedCmds = getBlockedCommands(remoteJid);
    if (blockedCmds.includes(commandName)) {
      await sendWarningReply(`🛑 *COMANDO DESATIVADO!*`);
      return;
    }
  }

  if (ONLY_GROUP_ID && ONLY_GROUP_ID !== remoteJid) return;

  if (activeGroup) {
    if (!verifyPrefix(prefix, remoteJid) || !hasTypeAndCommand({ type, command })) {
      
      if (isActiveAutoResponderGroup(remoteJid)) {
        const response = getAutoResponderResponse(fullMessage);
        if (response) await sendReply(response);
      }

      // 🛑 REMOVIDO: O bloco que respondia "Esqueceu? O prefixo é..." foi deletado aqui
      // para evitar que um bot ative o outro em loop.

      return;
    }

    // --- VERIFICAÇÃO DE PERMISSÃO ---
    if (!(await checkPermission({ type, ...paramsHandler })) && !isOwner) {
      const msgDeboche = type === "owner" 
        ? "🛑 *ALTO LÁ!* Esse comando é restrito ao meu *Dono e Mestre Supremo Leandro*."
        : "🤨 *Quem você pensa que é?* Comando sagrado para os ADMs.";
      
      await sendErrorReply(msgDeboche);
      return;
    }

    // --- MODO SÓ ADM ---
    if (isActiveOnlyAdmins(remoteJid) && !(await isAdmin({ remoteJid, userLid, socket })) && !isOwner) {
      await sendWarningReply("💅 Só os chefes mandam aqui agora!");
      return;
    }
  }

  // --- TRAVA DE GRUPO DESATIVADO ---
  if (!isOwner && !activeGroup) {
    if (verifyPrefix(prefix, remoteJid) && hasTypeAndCommand({ type, command })) {
      if (command.name !== "on") {
        await sendWarningReply("🥱 Este grupo está desativado.");
        return;
      }
    } else {
      return;
    }
  }

  if (!verifyPrefix(prefix, remoteJid)) return;

  const groupPrefix = getPrefix(remoteJid);

  // 🛑 REMOVIDO: O bloco que respondia quando a mensagem era IGUAL ao prefixo
  // (Evita que o bot responda apenas ao caractere "!" ou ".")

  if (!hasTypeAndCommand({ type, command })) {
    // 🛑 REMOVIDO: Resposta de "Tá inventando comando?" 
    // Isso evita respostas desnecessárias que podem gerar loops.
    return;
  }

  // --- EXECUÇÃO DO COMANDO ---
  try {
    await command.handle({
      ...paramsHandler,
      type,
      startProcess,
    });
  } catch (error) {
    if (badMacHandler.handleError(error, `command:${command?.name}`)) return;

    if (error instanceof InvalidParameterError) {
      await sendWarningReply(`❌ Parâmetros errados. ${error.message}`);
    } else if (error instanceof WarningError) {
      await sendWarningReply(`⚠️ ${error.message}`);
    } else {
      errorLog("Erro ao executar comando", error);
      await sendErrorReply(`🤦‍♀️ Erro no comando ${command.name}!`);
    }
  }
}