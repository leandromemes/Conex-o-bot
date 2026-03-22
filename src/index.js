/*
 * By: Dev Gui & Leandro Rocha (Multiconexão com Firebase + Auto-Restauração)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./connection.js";
import { badMacHandler } from "./utils/badMacHandler.js";
import { bannerLog, errorLog, infoLog, successLog } from "./utils/logger.js";
import { listenForNewConnections } from "./firebase.js"; 

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sessoesAtivas = new Set();

process.on("uncaughtException", (error) => {
  if (badMacHandler.handleError(error, "uncaughtException")) return;
  if (error.message.includes("stream closed")) return;
});

/**
 * Função principal de conexão
 */
async function handleConnection(phoneNumber) {
    if (sessoesAtivas.has(phoneNumber)) return;
    sessoesAtivas.add(phoneNumber);
    
    try {
        await connect(phoneNumber);
        // Mantém no Set para evitar triggers duplicados do Firebase
        setTimeout(() => sessoesAtivas.delete(phoneNumber), 60000);
    } catch (err) {
        sessoesAtivas.delete(phoneNumber);
        errorLog(`Erro na instância ${phoneNumber}`);
    }
}

/**
 * NOVA FUNÇÃO: Varre as pastas locais e reconecta sessões salvas
 */
async function restoreSessions() {
    const authPath = path.resolve(__dirname, "..", "assets", "auth");
    if (!fs.existsSync(authPath)) return;

    const files = fs.readdirSync(authPath);
    for (const file of files) {
        // Se o nome da pasta for um número de telefone (só números e mais de 10 dígitos)
        if (/^\d+$/.test(file) && file.length > 10) {
            infoLog(`[RESTAURADOR] Sessão encontrada: ${file}. Reconectando...`);
            handleConnection(file);
        }
    }
}

async function startBot() {
  try {
    process.setMaxListeners(0); 
    bannerLog();
    infoLog("Iniciando sistema de multiconexão...");

    // 1. Inicia o Bot Principal
    connect().then(() => {
        successLog("✅ Bot Principal Online!");
    });

    // 2. RESTAURA SESSÕES ANTIGAS (Lê as pastas locais)
    await restoreSessions();

    // 3. Ativa o monitoramento do Firebase para NOVOS números
    listenForNewConnections(handleConnection);

    successLog("✅ SISTEMA ONLINE, RESTAURADO E VIGIANDO O FIREBASE!");

  } catch (error) {
    errorLog(`Erro fatal: ${error.message}`);
    process.exit(1);
  }
}

startBot();