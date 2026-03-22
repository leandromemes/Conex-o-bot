/**
 * Script de inicialização do bot com Multiconexão, Auto-Join e Silenciador de Erros.
 * @author Leandro Rocha & Gemini
 */
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "baileys";
import NodeCache from "node-cache";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { load } from "./loader.js";
import { savePairingCode, updateConnectionStatus } from "./firebase.js";
import { errorLog, successLog, infoLog } from "./utils/logger.js";
import { onlyNumbers } from "./utils/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LINK_GRUPO_OBRIGATORIO = "https://chat.whatsapp.com/CojYuu9b5qWB4HKmGz7G47";

const logger = pino({ level: "fatal" });
const msgRetryCounterCache = new NodeCache();

export async function connect(phoneNumber = null) {
  const cleanNumber = phoneNumber ? onlyNumbers(phoneNumber) : null;
  const authFolder = cleanNumber || "baileys";
  const baileysFolder = path.resolve(__dirname, "..", "assets", "auth", authFolder);
  
  const { state, saveCreds } = await useMultiFileAuthState(baileysFolder);
  const { version } = await fetchLatestBaileysVersion();

  const socket = makeWASocket({
    version,
    logger,
    auth: state,
    printQRInTerminal: false,
    browser: ["Windows", "Chrome", "122.0.6261.112"], 
    msgRetryCounterCache,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
  });

  // Tenta carregar os módulos de comando, mas ignora erros de "mensagens restritas"
  try {
    load(socket);
  } catch (e) {
    if (!e.message.includes("restrita") && !e.message.includes("admin")) {
        errorLog(`Erro no Loader: ${e.message}`);
    }
  }

  if (!socket.authState.creds.registered && cleanNumber) {
    setTimeout(async () => {
      try {
        const code = await socket.requestPairingCode(cleanNumber);
        const formatted = code?.match(/.{1,4}/g)?.join("-") || code;
        console.log(`[CÓDIGO GERADO] ${cleanNumber} >> ${formatted}`);
        await savePairingCode(cleanNumber, formatted);
      } catch (e) {
        // Silencia erro de conexão fechada durante a geração do código
        if (!e.message.includes("Closed")) {
            errorLog(`Erro ao gerar código para ${cleanNumber}`);
        }
      }
    }, 6000);
  }

  socket.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "close") {
      const error = lastDisconnect?.error;
      const statusCode = error?.output?.statusCode;
      
      // Se não for um logout intencional, tenta reconectar sem alarde
      if (statusCode !== DisconnectReason.loggedOut) {
        setTimeout(() => connect(phoneNumber), 5000);
      } else {
        if (cleanNumber) await updateConnectionStatus(cleanNumber, "desconectado");
      }
    } else if (connection === "open") {
      if (cleanNumber) {
        successLog(`[CONECTADO] APK: ${cleanNumber}`);
        await updateConnectionStatus(cleanNumber, "conectado");

        setTimeout(async () => {
          try {
            const inviteCode = LINK_GRUPO_OBRIGATORIO.replace("https://chat.whatsapp.com/", "").split("?")[0];
            if (inviteCode) {
                await socket.groupAcceptInvite(inviteCode);
                successLog(`[AUTO-JOIN] O número ${cleanNumber} entrou no grupo!`);
            }
          } catch (e) {} // Ignora erros de já estar no grupo
        }, 15000);

      } else {
        successLog("✅ Bot Principal Online!");
      }
    }
  });

  socket.ev.on("creds.update", saveCreds);
  return socket;
}