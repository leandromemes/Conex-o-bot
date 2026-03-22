import { delay } from "baileys";
import path from "node:path";
import { ASSETS_DIR, PREFIX } from "../../config.js";
import { onlyNumbers } from "../../utils/index.js";
import { DangerError } from "../../errors/index.js";

export default {
  name: "bam",
  description: "Simula a remoção de um membro com áudio e sticker",
  commands: ["bam"],
  usage: `${PREFIX}bam @marcar ou marque a mensagem`,

  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({
    isReply,
    replyLid,
    remoteJid,
    sendSuccessReact,
    sendAudioFromFile,
    sendStickerFromFile,
    sendText,
    webMessage,
    isGroup
  }) => {
    if (!isGroup) {
      throw new DangerError("Este comando só pode ser usado em grupos.");
    }

    try {
      // 1. Identifica o alvo usando a mesma lógica que funciona no seu Mute
      const mentionedJid = webMessage.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      
      const targetLid = replyLid 
        ? replyLid 
        : mentionedJid 
          ? (mentionedJid.includes("@lid") ? mentionedJid : `${onlyNumbers(mentionedJid)}@lid`)
          : null;

      if (!targetLid) {
        throw new DangerError("⚠️ Você precisa mencionar alguém ou responder a uma mensagem!");
      }

      const targetNumber = onlyNumbers(targetLid);

      // 2. Reação e Mensagem de Texto
      await sendSuccessReact();
      await sendText(`✅ O inseto @${targetNumber} foi removido com sucesso! 👋`, [targetLid]);

      // 3. Enviar Figurinha primeiro (é mais leve que o áudio)
      // O arquivo deve estar em: assets/samples/bam.webp
      const stickerPath = path.join(ASSETS_DIR, "samples", "bam.webp");
      await delay(1000); // Pequena pausa para o WhatsApp não dar block
      await sendStickerFromFile(stickerPath);

      // 4. Enviar Áudio (Como se estivesse gravando)
      // O arquivo deve estar em: assets/samples/ban.mp3
      const audioPath = path.join(ASSETS_DIR, "samples", "ban.mp3");
      await delay(2000); // Pausa maior antes do áudio para evitar rate-overlimit
      await sendAudioFromFile(audioPath, true, false); 

    } catch (error) {
      if (error instanceof DangerError) throw error;
      
      console.error("Erro no ban fake completo:", error);
      // Se der erro de limite, avisa mas não trava o bot
      if (error.message?.includes('rate-overlimit')) {
        return; 
      }
    }
  },
};