/**
 * Desenvolvido por: Leandro Rocha & Gemini
 * Foco: Listar membros silenciados no grupo atual
 */
import { PREFIX } from "../../config.js";
import { DangerError } from "../../errors/index.js";
import { checkIfMemberIsMuted } from "../../utils/database.js";

export default {
  name: "mutados",
  description: "Lista todos os usuários que estão mutados no grupo.",
  commands: ["mutados", "listamute"],
  usage: `${PREFIX}mutados`,

  /**
   * @param {CommandHandleProps} props
   */
  handle: async ({ remoteJid, sendReply, isGroup, getGroupMetadata }) => {
    if (!isGroup) {
      throw new DangerError("Este comando só pode ser usado em grupos.");
    }

    const groupMetadata = await getGroupMetadata();
    const participants = groupMetadata.participants;
    let listaMutados = [];
    let mencoes = [];

    // Percorre os participantes para ver quem está mutado no banco
    for (const participant of participants) {
      if (checkIfMemberIsMuted(remoteJid, participant.id)) {
        listaMutados.push(`@${participant.id.split("@")[0]}`);
        mencoes.push(participant.id);
      }
    }

    if (listaMutados.length === 0) {
      return await sendReply("✅ Não há nenhum usuário mutado neste grupo.");
    }

    let texto = `*≡ LISTA DE MUTADOS ≡*\n\n`;
    texto += `Total: ${listaMutados.length}\n\n`;
    texto += listaMutados.join("\n");
    texto += `\n\n_Para desmutar todos, use ${PREFIX}limparmuto_`;

    await sendReply(texto, mencoes);
  },
};