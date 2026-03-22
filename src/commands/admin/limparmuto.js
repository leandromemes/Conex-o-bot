/**
 * Desenvolvido por: Leandro Rocha & Gemini
 * Foco: Desmutar todos os membros de uma vez
 */
import { PREFIX } from "../../config.js";
import { DangerError } from "../../errors/index.js";
import { unmuteMember, checkIfMemberIsMuted } from "../../utils/database.js";

export default {
  name: "limparmuto",
  description: "Desmuta todos os membros do grupo de uma vez só.",
  commands: ["limparmuto", "unmuteall"],
  usage: `${PREFIX}limparmuto`,

  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({ remoteJid, sendSuccessReply, isGroup, getGroupMetadata }) => {
    if (!isGroup) {
      throw new DangerError("Este comando só pode ser usado em grupos.");
    }

    const groupMetadata = await getGroupMetadata();
    const participants = groupMetadata.participants;
    let contador = 0;

    // Itera sobre todos e remove do banco se estiverem mutados
    for (const participant of participants) {
      if (checkIfMemberIsMuted(remoteJid, participant.id)) {
        unmuteMember(remoteJid, participant.id);
        contador++;
      }
    }

    if (contador === 0) {
      return await sendSuccessReply("O grupo já está limpo! Ninguém estava mutado.");
    }

    await sendSuccessReply(`✅ Sucesso! ${contador} usuário(s) foram desmutados e agora podem falar.`);
  },
};