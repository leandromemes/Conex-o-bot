/**
 * Serviço de Integração Firebase para Multiconexão
 * @author Leandro Rocha | Gemini
 */
import admin from "firebase-admin";
import fs from "node:fs";
import { 
  FIREBASE_ADMIN_CREDENTIALS, 
  FIREBASE_DATABASE_URL 
} from "./config.js";
import { infoLog, errorLog, successLog } from "./utils/logger.js";

if (fs.existsSync(FIREBASE_ADMIN_CREDENTIALS)) {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(FIREBASE_ADMIN_CREDENTIALS),
      databaseURL: FIREBASE_DATABASE_URL,
    });
  }
} else {
  errorLog("Arquivo de credenciais não encontrado!");
}

const db = admin.database();
export const ServerValue = admin.database.ServerValue;

/**
 * Monitora o banco de dados em tempo real
 */
export function listenForNewConnections(onNewConnection) {
  const ref = db.ref("conexoes_whatsapp");

  // .on("value") é o gatilho mais forte do Firebase. 
  // Ele dispara sempre que QUALQUER dado na tabela mudar.
  ref.on("value", (snapshot) => {
    snapshot.forEach((child) => {
      const data = child.val();
      const phoneNumber = child.key;

      // Se encontrar alguém pedindo pareamento (requestPairing true)
      if (data.requestPairing === true) {
        infoLog(`[FIREBASE] Solicitação detectada para: ${phoneNumber}`);

        // TRAVA IMEDIATA: Mudamos para false para não entrar em loop
        db.ref(`conexoes_whatsapp/${phoneNumber}`).update({ 
            requestPairing: false, 
            status: "processando" 
        });

        // Avisa o index.js para ligar o bot desse número
        onNewConnection(phoneNumber);
      }
    });
  });
}

/**
 * Salva o código de 8 dígitos no Firebase para o APK ler
 */
export async function savePairingCode(phoneNumber, code) {
  try {
    await db.ref(`conexoes_whatsapp/${phoneNumber}`).update({
      pairingCode: String(code),
      updatedAt: ServerValue.TIMESTAMP,
      status: "aguardando_codigo" 
    });
    successLog(`[FIREBASE] Código ${code} enviado com sucesso para ${phoneNumber}`);
  } catch (error) {
    errorLog(`Erro ao salvar código: ${error.message}`);
  }
}

/**
 * Atualiza o status da conexão
 */
export async function updateConnectionStatus(phoneNumber, status) {
  try {
    await db.ref(`conexoes_whatsapp/${phoneNumber}`).update({
      status: status,
      lastUpdate: new Date().toISOString()
    });
  } catch (error) {}
}

export default admin;