import {
  SlashCommandBuilder,
  type Client,
  type ChatInputCommandInteraction,
  Events,
} from 'discord.js'
import { handleRulesAdd, handleRulesList, handleRulesRemove, handleRulesClear } from './commands.ts'

export const rulesCommand = new SlashCommandBuilder()
  .setName('rules')
  .setDescription('Manage server rules')
  .addSubcommand(sub => sub.setName('list').setDescription('Show all rules'))
  .addSubcommand(sub =>
    sub.setName('add').setDescription('Add a rule').addStringOption(opt =>
      opt.setName('text').setDescription('Rule text').setRequired(true)
    )
  )
  .addSubcommand(sub =>
    sub.setName('remove').setDescription('Remove a rule by number').addIntegerOption(opt =>
      opt.setName('number').setDescription('Rule number').setRequired(true).setMinValue(1)
    )
  )
  .addSubcommand(sub => sub.setName('clear').setDescription('Clear all rules'))

export function registerRulesModule(client: Client): void {
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'rules') return

    const sub = interaction.options.getSubcommand()
    const handlers: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
      add: handleRulesAdd,
      list: handleRulesList,
      remove: handleRulesRemove,
      clear: handleRulesClear,
    }

    try {
      await handlers[sub]?.(interaction)
    } catch (err) {
      console.error('[rules]', err)
      const msg = 'Something went wrong. Please try again.'
      if (interaction.deferred) await interaction.editReply(msg)
      else if (!interaction.replied) await interaction.reply({ content: msg, ephemeral: true })
    }
  })
}
